// Phase 14 fix wave, structures group D (node, the game's whole ground: tests/layout/world-node.mjs, and the real player.js):
//   S-06  the outposts are solid on foot (a walk straight at each hut, stall, store and smokehouse stops at its wall), their
//         buildings are made of parts, not single boxes, and the stall, store and smokehouse stand near the hut's own height
//   S-08  berths run the length of the jetties: each outpost jetty side, Palm Ring's walkway, the Key jetty's east side; a boat on a
//         walkway face keeps her hull short of the wider head
//   S-10  Driftwood Key: no shrub or sea grape on a building plot's yard; the stall and the settlers' board clear of the house door
//   S-12  the reef stones are more than a box (a slab that narrows, a glyph on each face) and stay cheap
//   N3    moored at any quay or jetty the game offers "E step ashore", and E puts you on its top, not under it
//   node --import ./tests/zone/on-index.mjs tests/p14/structures-d-node.mjs
// Before the fixes: the walk passed through every outpost hut; outpost berths 3.5-6.5 m a side, Palm Ring 3.4 m, the Key's east
// side 3.8 m; at a quay away from the Key the prompt was "E jump overboard".
import * as THREE from 'three';
const { playerRig } = await import('../move/node-rig.mjs');
const { W, ISLANDS } = await import('../layout/world-node.mjs');
const O = await import('../../outposts.js');
const D = await import('../../docking.js');
const IG = await import('../../integrate.js');
const { createGameState } = await import('../../state.js');
const { HOME_CLEAR } = await import('../../veg-kit.js');
const { PLOTS } = await import('../../home.js');

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? '  ' + info : ''}`); if (!cond) fails++; };
const G = (x, z) => W.groundAt(x, z), f1 = (v) => (+v).toFixed(1);
const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
const ALL = ['jetty', 'hut', 'stall', 'store', 'smoke', 'beacon'];

// ── S-06 / S-08 on the pure site and geometry ──
for (const S of O.SITES) {
  const P0 = O.findSite(G, ISL[S.island], S); if (!P0) { ok(`${S.id}: placed`, false); continue; }
  const P = { ...S, ...P0 }, C = O.outpostColliders(P, ALL, G), room = O.hutRoom(P, G);
  const near = (Q, r) => C.boxes.filter((b) => Math.hypot(b.x - Q.x, b.z - Q.z) < r).length;   // (thin walls since the buildings can be walked round and into)
  ok(`${S.id}: solid walls at the hut, the stall, the store and the smokehouse`, near(room, 3) >= 5 && ['stall', 'store', 'smoke'].every((k) => near(P[k], 2.2) >= 1), C.boxes.length);
  ok(`${S.id}: the beacon and the jetty's pile heads are posts`, C.obs.length >= 3, C.obs.length);
  const dys = ['stall', 'store', 'smoke'].map((k) => Math.abs(P[k].y - P.hut.y));
  ok(`${S.id}: the stall, store and smokehouse stand within ${f1(O.OUTPOST.stepDy * 1.7)} m of the hut's ground`, dys.every((d) => d <= O.OUTPOST.stepDy * 1.7 + 1e-6), dys.map(f1).join(' '));
  const geo = O.buildOutpostGeometry(P, ALL, G), tris = geo.attributes.position.count / 3;
  const bg = O.buildOutpostGeometry(P, ALL, G, true), bare = bg.attributes.position.count / 3; bg.dispose();   // (bare: what is drawn until you stand at the hut)
  ok(`${S.id}: buildings made of parts, under 12000 triangles, and under 22000 with the hut's own things in it`, bare > 3000 && bare < 12000 && tris < 22000, [bare, tris]);
  geo.dispose();
  {   // the hut's thatch is a gable: highest along its ridge, falling to the eaves both sides (it once splayed up into a V)
    const hg = O.buildOutpostGeometry(P, ['jetty', 'hut'], G), pa = hg.attributes.position.array, ry = room.rot;
    let ridge = -Infinity, eave = [-Infinity, -Infinity];
    for (let i = 0; i < pa.length; i += 3) {
      const dx = pa[i] - room.x, dz = pa[i + 2] - room.z, lx = dx * Math.cos(ry) - dz * Math.sin(ry), lz = dx * Math.sin(ry) + dz * Math.cos(ry);
      if (Math.abs(lx) > 2.4) continue;
      if (Math.abs(lz) < 0.3) ridge = Math.max(ridge, pa[i + 1]);
      else if (Math.abs(lz) > 1.6 && Math.abs(lz) < 2.1) eave[lz > 0 ? 1 : 0] = Math.max(eave[lz > 0 ? 1 : 0], pa[i + 1]);
    }
    hg.dispose();
    ok(`${S.id}: the hut's roof rises to its ridge from both eaves`, eave.every((e) => ridge - e > 0.7), `ridge ${f1(ridge)}, eaves ${eave.map(f1).join(' / ')}`);
  }
  if (!S.keeper) {
    const b = D.dockBerths(IG.outpostJettySpec(P), G), least = Math.min(...b.map((q) => q.a1 - q.a0));
    ok(`${S.id}: a berth each side of at least 8 m (was 3.5-6.5)`, b.length === 2 && least >= 8, `${b.map((q) => f1(q.a1 - q.a0)).join(' / ')} m, jetty ${P.len} m`);
    ok(`${S.id}: still deep at the jetty end`, P.depth >= S.depth, f1(P.depth));
  }
}

// ── S-08: walkway berths ──
{
  const rec = W.islands.find((r) => r.id === 'atoll'); for (let k = 0; k < 8000 && !rec.loaded; k++) W.update(k * 0.016, { x: ISL.atoll.x, y: 0, z: ISL.atoll.z });
  const b = rec.docks[0].berth, wk = D.dockBerths(D.shoreWalkSpec('atoll', 'Palm Ring jetty', b), G);
  ok('Palm Ring jetty: its walkway is a berth each side, at least 10 m (was the 3.4 m head only)', wk.length === 2 && wk.every((q) => q.a1 - q.a0 >= 10), wk.map((q) => f1(q.a1 - q.a0)).join(' / '));
  const hw = D.dockBerths(D.homeWalkSpec(W.dock, W.dockDeck), G);
  ok('Driftwood Key jetty: its east side is a berth along the walkway, at least 12 m (was 3.8 m)', hw.length === 1 && hw[0].a1 - hw[0].a0 >= 12, hw.map((q) => f1(q.a1 - q.a0)).join());
  ok('a dock whose head is no wider than its walkway gets no second berth', D.shoreWalkSpec('x', 'x', { ...b, headW: b.w }) === null);
  // a sloop on the Palm Ring walkway, her bow toward the head: the lines put her whole hull short of the head's corner
  const B = wk[0], H = D.hullFor(1), deepAll = () => true;
  for (const face of [1, -1]) {
    const a = B.a1 - 0.5, th = Math.atan2(B.ax * face, B.az * face), d = H.bmax + 0.2, cx = B.ox + B.ax * a + B.nx * d, cz = B.oz + B.az * a + B.nz * d;
    const x = cx - Math.sin(th) * H.zm, z = cz - Math.cos(th) * H.zm, fit = D.fitBerth(B, H, x, z, th, {}, deepAll);
    const end = fit.aNom + Math.max(face * (H.z1 - H.zm), face * (H.z0 - H.zm));
    ok(`a sloop on the walkway (${face > 0 ? 'bow' : 'stern'} to the head): hauled clear of the head, her end ${f1(B.f1 - end)} m short of it`, end <= B.f1 - 0.29, `${f1(end)} of ${f1(B.f1)}`);
  }
  const Y = await import('../../shipyard.js'), big = Y.TIERS.map((T, i) => D.hullFor(i)).filter((q) => q.L > 0).sort((p, q) => q.L - p.L)[0];
  const short = { ...B, a0: 0, a1: 6, f0: 0, f1: 6 }, th = Math.atan2(B.ax, B.az), mx = B.ox + B.ax * 3 + B.nx * (big.bmax + 0.2), mz = B.oz + B.az * 3 + B.nz * (big.bmax + 0.2);
  const fitS = D.fitBerth(short, big, mx - Math.sin(th) * big.zm, mz - Math.cos(th) * big.zm, th, {}, deepAll);
  ok(`a ${f1(big.L)} m boat does not take a 6 m walkway face`, !fitS.ok);
}

// ── S-10: the Key ──
{
  for (const id of ['workshop', 'icehouse', 'netloft', 'smokehouse', 'house']) {
    const p = PLOTS[id], need = Math.hypot(p.w, p.d) / 2 + 2.5;
    ok(`Driftwood Key ${id}: its plot and a yard round it are kept clear of new plants`, HOME_CLEAR.some(([x, z, r]) => Math.hypot(x - p.x, z - p.z) + need <= r + 0.01), `needs ${f1(need)} m`);
  }
  const ST = await import('../../settlers.js'), KP = await import('../../keyplan.js'), hp = KP.PADS.find((q) => q.id === 'house');
  const door = { x: hp.x + Math.sin(hp.ry) * (hp.d / 2 + 0.5), z: hp.z + Math.cos(hp.ry) * (hp.d / 2 + 0.5) };
  const bd = ST.TUNE.board;
  ok('the settlers\' board stands 7 m or more from the house door, off the path', Math.hypot(bd.x - door.x, bd.z - door.z) >= 7 && KP.pathDist(bd.x, bd.z) > 2.4, `${f1(Math.hypot(bd.x - door.x, bd.z - door.z))} m, path ${f1(KP.pathDist(bd.x, bd.z))} m`);
}

// ── S-12: the reef stones ──
{
  const ST = await import('../../regions/coral/stones.js'), CORAL = (await import('../../regions/coral/story.js'));
  const story = CORAL.STORY || CORAL.default || Object.values(CORAL).find((v) => v && Array.isArray(v.stones));
  const sys = ST.createStones({ pkg: { id: 'coral', story }, scene: new THREE.Scene(), world: { groundAt: () => -0.6 } });
  const tris = sys.mesh ? sys.mesh.geometry.attributes.position.count / 3 : 0, per = tris / sys.sites.length;
  ok('reef stones: more than the old six boxes a stone, still under 8000 triangles for all (made again 22 Dec 2026)', per > 100 && tris < 8000, `${tris} (${f1(per)} a stone)`);
  sys.dispose();
}

// ── S-06 on foot and N3 with the real player.js ──
const R = await playerRig(), P = R.player;
const state = createGameState(); state.g.outposts = O.cleanOutposts({ sites: Object.fromEntries(O.SITES.map((s) => [s.id, { built: ALL }])) });
const doc = globalThis.document; globalThis.document = undefined;   // (the beacon's halo texture is a canvas: not in node)
const outposts = O.createOutposts({ scene: R.scene, world: W, state, player: P, boat: R.boat, market: null, camera: R.camera });
globalThis.document = doc;
const settle = (n) => { for (let i = 0; i < n; i++) R.step(); };
// up from the helm (crew.js), then a step across her deck toward the rail on the dock's side (tx, tz), away from the tiller
const standUp = (tx, tz) => {
  if (P.prompt === 'E leave the helm') { R.press('KeyE'); settle(60); }
  if (P.mode === 'crew') { const h = R.boat.heading, lx = tx * Math.cos(h) - tz * Math.sin(h); R.crew.standAt(Math.sign(lx) * 0.6, 0.8); settle(20); }   // (boat space: +x her port side)
};
for (const s of outposts.sites) {
  const rec = W.islands.find((r) => r.id === s.island); for (let k = 0; k < 8000 && rec && !rec.loaded; k++) W.update(k * 0.016, { x: s.x, y: 0, z: s.z });
  // walk straight at the hut and on through it for 8 s, from whichever side (back or either end: the porch and the open door are in
  // front) has gentle ground and no other building on the way; then it must have come up to the hut's wall and stopped there
  const C = outposts.debug.colliders(s), hutBox = O.hutRoom(s, G), others = C.boxes.filter((b) => Math.hypot(b.x - hutBox.x, b.z - hutBox.z) > 4.6), fx = -Math.sin(hutBox.rot), fz = -Math.cos(hutBox.rot);
  const inBox = (q, x, z, pad = 0) => { const c = Math.cos(q.rot), sn = Math.sin(q.rot), dx0 = x - q.x, dz0 = z - q.z; return Math.abs(dx0 * c - dz0 * sn) < q.hw + pad && Math.abs(dx0 * sn + dz0 * c) < q.hd + pad; };
  let pick = null;
  for (const ang of [0, Math.PI, Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4]) {
    const ux = Math.sin(s.a + ang), uz = Math.cos(s.a + ang); if (ux * fx + uz * fz > 0.3) continue;
    const from = { x: hutBox.x + ux * 7, z: hutBox.z + uz * 7 };
    let worst = 0, blocked = false;
    for (let t = 0; t < 7; t += 0.5) {
      const x = from.x - ux * t, z = from.z - uz * t; worst = Math.max(worst, Math.abs(G(x - ux * 0.5, z - uz * 0.5) - G(x, z)) * 2);
      if (others.some((q) => inBox(q, x, z, 0.6)) || G(x, z) < -0.2) blocked = true;
    }
    if (!blocked && worst < 1.6 && (!pick || worst < pick.worst)) pick = { from, ux, uz, worst };
  }
  if (!pick) { ok(`${s.id}: a clear side to walk at the hut from`, false); continue; }
  const to = { x: hutBox.x - pick.ux * 8, z: hutBox.z - pick.uz * 8 };
  R.place('walk', pick.from.x, pick.from.z, Math.atan2(to.x - pick.from.x, to.z - pick.from.z)); R.keysTo(['KeyW']);
  let inside = 0, touched = false;
  for (let i = 0; i < 480; i++) { const p = P.position; R.cam.reset?.(Math.atan2(to.x - p.x, to.z - p.z), 0.3); R.step(); if (inBox(hutBox, p.x, p.z, -0.05)) inside++; if (inBox(hutBox, p.x, p.z, 0.8)) touched = true; }
  R.keysTo();
  ok(`${s.id}: walking at the hut comes up to its wall and never inside it`, touched && inside === 0, `${inside} frames inside, came up to it: ${touched}`);
  // and by the way in: from the foot of the steps up on the porch, in at the door, and on at the far wall, which stops you
  outposts.update(1, 0, { x: s.x, z: s.z });   // (its floors are walked on once it is drawn near you)
  const at = (lx, lz) => ({ x: hutBox.x + lx * Math.cos(hutBox.rot) + lz * Math.sin(hutBox.rot), z: hutBox.z - lx * Math.sin(hutBox.rot) + lz * Math.cos(hutBox.rot) }), fy = O.outpostWalk(s, ALL, G)[0].y;
  const go = (q, n, r = 0.3) => { R.keysTo(['KeyW']); for (let i = 0; i < n; i++) { const p = P.position; if (Math.hypot(q.x - p.x, q.z - p.z) < r) break; R.cam.reset?.(Math.atan2(q.x - p.x, q.z - p.z), 0.3); R.step(); } R.keysTo(); };
  R.place('walk', s.door.x, s.door.z, 0); settle(5); go(at(0, -2.2), 400); const y1 = P.position.y; go(at(0.3, -0.3), 300); const p1 = { ...P.position }, in1 = inBox(hutBox, p1.x, p1.z, -0.2); go(at(0.7, 6), 200); const in2 = inBox(hutBox, P.position.x, P.position.z);
  ok(`${s.id}: up the steps on to the porch, in at the door, and the far wall holds`, Math.abs(y1 - fy) < 0.12 && Math.abs(p1.y - fy) < 0.12 && in1 && in2, `floor ${fy.toFixed(2)}, porch ${y1.toFixed(2)}, inside ${p1.y.toFixed(2)} ${in1} ${in2}`);
}

// N3: a quay that only world.walkHeight knows (as Gullhaven's and Ravenhithe's are), at two heights; and an outpost jetty
{
  const base = W.walkHeight.bind(W);
  for (const top of [1.35, 1.9]) {
    const Q = { x0: 300, x1: 304.2, z0: -340, z1: -300 };
    W.walkHeight = (x, z) => (x > Q.x0 && x < Q.x1 && z > Q.z0 && z < Q.z1 ? Math.max(top, base(x, z)) : base(x, z));
    ok(`quay at ${top} m: open water under it`, G(302, -320) < -1, f1(G(302, -320)));
    R.setTier('sloop'); R.moor(304.2 + 2.0, -320, 0); P.setMode('helm'); settle(20); standUp(-1, 0);
    ok(`moored at a quay ${top} m high: the prompt is "E step ashore"`, P.prompt === 'E step ashore', P.prompt);
    R.press('KeyE'); settle(120);
    const p = P.position;
    ok(`quay at ${top} m: E puts you on its top`, P.mode === 'walk' && p.x > Q.x0 && p.x < Q.x1 && Math.abs(p.y - top) < 0.15, `${P.mode} (${f1(p.x)}, ${p.y.toFixed(2)}, ${f1(p.z)})`);
    R.hold = null;
  }
  W.walkHeight = base;
  const s = outposts.sites.find((q) => q.id === 'reef-edge-hut'), a = s.a, dx = Math.sin(a), dz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
  const u = s.len - 5, bx = s.x + dx * u + tx * 2.6, bz = s.z + dz * u + tz * 2.6;
  outposts.update(1, 0, { x: s.x, z: s.z });   // (the jetty is walked on once it is drawn near you)
  R.setTier('sloop'); R.moor(bx, bz, a); P.setMode('helm'); settle(20); standUp(-tx, -tz);
  ok('moored alongside an outpost jetty: "E step ashore"', P.prompt === 'E step ashore', P.prompt);
  R.press('KeyE'); settle(120);
  ok('E puts you on the outpost jetty\'s deck', P.mode === 'walk' && Math.abs(P.position.y - (O.OUTPOST.deckY + 0.08)) < 0.15, `${P.mode} y ${P.position.y.toFixed(2)}`);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
