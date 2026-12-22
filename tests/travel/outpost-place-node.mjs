// Nobody is left in a wall or under a floor when an outpost grows, with the real player.js (tests/move/node-rig.mjs). Node only, about four minutes (--only=lee-berth,... for some of them):
//   node --import ./tests/zone/on-index.mjs tests/travel/outpost-place-node.mjs [--verbose]     prints PASS / FAIL, exits 1 on a failure
//   What the hills themselves do (a slope the player slides down or will not climb) is not looked at: only walls and floors.
// 1. All six sites, each step in turn: standing anywhere where it goes, or by the E point its panel opens from, the player ends clear of
//    every wall, on the floor, with a way out, and the ones put somewhere else really walk away from there (the real player, W held).
// 2. The same as a co-op guest when the host's build arrives, and after loading a save made there before the step was built.
// 3. Someone well clear of it, at the helm or diving is not touched; a held load waits for the world; the room of a built hut stays yours.
const { playerRig } = await import('../move/node-rig.mjs'), { W } = await import('../layout/world-node.mjs');
const O = await import('../../outposts.js'), { standNear, clearOf, WALKER } = await import('../../home.js'), { createGameState } = await import('../../state.js');
const { coopHub } = await import('../../coophome.js'), { encodeOutposts } = await import('../../coophome-rules.js');
let bad = 0; const ok = (c, m, info = '') => { if (!c) { bad++; process.exitCode = 1; } console.log(`${c ? 'PASS' : 'FAIL'} ${m}${c || info === '' ? '' : ' : ' + JSON.stringify(info).slice(0, 500)}`); };
const R = await playerRig(), P = R.player, state = createGameState(), G = (x, z) => W.groundAt(x, z), ALL = O.OUTPOST_STEPS.map((s) => s.id);
const doc = globalThis.document; globalThis.document = undefined; globalThis.window ??= globalThis;
const ops = O.createOutposts({ scene: R.scene, world: W, state, player: P, boat: R.boat, market: null, camera: R.camera }); globalThis.document = doc;
const save = (built) => ({ sites: Object.fromEntries(O.SITES.map((s) => [s.id, { built }])), mats: { wood: 9999, stone: 9999, rope: 9999 } });
const set = (built) => { P.position.set(5000, 0, 5000); state.g.outposts = O.cleanOutposts(save(built)); state.g.money = 1e7; state.emit('load', state.g); ops.update(1, 0, { x: 5000, z: 5000 }); };
const near = (p, R0 = 8) => ({ surface: (x, z) => W.walkHeight(x, z), ground: G, boxes: W.boxesNear(p.x, p.z, R0 + 1).slice(), posts: W.obstaclesNear(p.x, p.z, R0 + 1).slice(), R: R0 });
const stand = (x, z, y) => { P.setMode('walk', { x, z, y, facing: 0 }); P.velocity.set(0, 0, 0); for (let i = 0; i < 3; i++) R.step(); };
const SEA = -0.7;   // deep enough to swim off
/** What is wrong with where the player is, or ''. */
function wrong() {
  const p = P.position, N = near(p), h = W.walkHeight(p.x, p.z), g = G(p.x, p.z); if (!clearOf(p.x, p.z, N.boxes, N.posts, WALKER.r - 0.02)) return 'in a wall';
  if (h > p.y + 0.1 && h - g < WALKER.head) return `under a floor ${(h - p.y).toFixed(2)} m up`; return standNear(p.x, p.z, p.y, N) && !wayOut() && !wayOut(0.1) ? 'shut in' : '';
}
/** The way from the player to anywhere 6 m off, or into water to swim in, over a grid of C m, as points; null when there is none. */
function wayOut(C = 0.2) {
  const p = P.position, n = Math.ceil(6.4 / C), M = 2 * n + 1, N = near(p, 7), from = new Int32Array(M * M).fill(-2), ys = new Float32Array(M * M), q = [n * M + n], at = (k) => [p.x + (Math.floor(k / M) - n) * C, p.z + (k % M - n) * C];
  from[q[0]] = -1; ys[q[0]] = p.y;
  for (let i = 0; i < q.length; i++) {
    const k = q[i], a = Math.floor(k / M), b = k % M; if (Math.hypot(a - n, b - n) * C > 6 || ys[k] < SEA) { const path = []; for (let j = k; j >= 0; j = from[j]) path.push(at(j)); return path.reverse().filter((_, j, L) => j % 2 === 0 || j === L.length - 1); }
    for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (a + da) * M + b + db; if (a + da < 0 || a + da >= M || b + db < 0 || b + db >= M || from[j] !== -2) continue; const [x, z] = at(j), h = W.walkHeight(x, z); if (Math.abs(h - ys[k]) > 0.4 || (h < G(x, z) + 0.02 && h - ys[k] > 0.9 * C) || !clearOf(x, z, N.boxes, N.posts, WALKER.r + 0.01)) { from[j] = -3; continue; } from[j] = k; ys[j] = h; q.push(j); }
  }
  return null;
}
/** The real player tries sixteen ways out with a turn now and then: the farthest they come. Slow; for when the path runs into a bank. */
function wander() {
  const { x, y, z } = P.position; let best = 0; for (let a = 0; a < 16 && best < 5; a++) { stand(x, z, y); R.keysTo(['KeyW']); for (let k = 0; k < 300; k++) { R.cam.reset?.(a * Math.PI / 8 + Math.floor(k / 75) * (a % 2 ? 0.8 : -0.8), 0.3); R.step(); } best = Math.max(best, Math.hypot(P.position.x - x, P.position.z - z)); } R.keysTo(); return best;
}
/** The real player walks that way: how far from the start they come. */
function walkOut() {
  const x0 = P.position.x, z0 = P.position.z, path = wayOut() || wayOut(0.1); if (!path) return -1;
  for (const [x, z] of path) { R.keysTo(['KeyW']); for (let i = 0; i < 90 && Math.hypot(x - P.position.x, z - P.position.z) > 0.15; i++) { R.cam.reset?.(Math.atan2(x - P.position.x, z - P.position.z), 0.3); R.step(); } } R.keysTo();
  return P.position.y < SEA + 0.25 || P.mode === 'swim' ? 9 : Math.hypot(P.position.x - x0, P.position.z - z0);
}
/** Places to stand while the step is not there yet: all over its walls, posts and floors, and round the E points. */
function places(s, built, step) {
  const a = O.outpostColliders(s, built, G), b = O.outpostColliders(s, [...built, step], G), old = new Set([...a.boxes, ...a.obs].map((q) => `${q.x.toFixed(2)},${q.z.toFixed(2)}`)), out = [];
  const fresh = [...b.boxes, ...b.obs, ...(step === 'hut' ? O.outpostWalk(s, ['hut'], G) : [])].filter((q) => !old.has(`${q.x.toFixed(2)},${q.z.toFixed(2)}`));
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const q of fresh) { const r = (q.r ?? Math.hypot(q.hw, q.hd)) + 0.3; x0 = Math.min(x0, q.x - r); x1 = Math.max(x1, q.x + r); z0 = Math.min(z0, q.z - r); z1 = Math.max(z1, q.z + r); }
  const nx = Math.min(9, Math.ceil((x1 - x0) / 0.45)), nz = Math.min(9, Math.ceil((z1 - z0) / 0.45)); for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) out.push([x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz]);
  for (let k = 0; k < 8; k++) out.push([s.door.x + Math.sin(k * 0.785) * 1.8, s.door.z + Math.cos(k * 0.785) * 1.8]); return out;
}
const free = (x, z) => { const p = { x, z }, N = near(p); return W.walkHeight(x, z) > -0.6 && clearOf(x, z, N.boxes, N.posts) && standNear(x, z, W.walkHeight(x, z), N) === null; };

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
for (const s of ops.sites) {
  if (only && !only.includes(s.id)) continue;
  const rec = W.islands.find((r) => r.id === s.island); for (let k = 0; k < 8000 && rec && !rec.loaded; k++) W.update(k * 0.016, { x: s.x, y: 0, z: s.z });
  const worst = [], stuck = []; let n = 0, moved = 0, walked = 0, far = 0;
  for (const [i, step] of ALL.entries()) {
    const built = ALL.slice(0, i); set(built); const L = places(s, built, step).filter(([x, z]) => free(x, z)); let w = 0;
    for (const [x, z] of L) {
      set(built); stand(x, z); const a = P.position.clone(), r = ops.build(s.id, step); if (!r.ok) { worst.push([step, r.reason]); break; }
      ops.update(0.016, 0, { x, z }); const d = Math.hypot(P.position.x - a.x, P.position.z - a.z), up = P.position.y - a.y; for (let k = 0; k < 20; k++) R.step();
      n++; far = Math.max(far, d); const e = wrong(); if (e) worst.push([step, +x.toFixed(1), +z.toFixed(1), e]);
      if (d > 0.01 || up > 0.1) { moved++; if (w < 6 && moved % 3 === 0) { w++; walked++; const c = P.position.clone(); let to = walkOut(); if (to < 4) { stand(c.x, c.z, c.y); to = wander(); } if (to < 4) stuck.push([step, +x.toFixed(1), +z.toFixed(1), +to.toFixed(1)]); } }
    }
  }
  ok(!worst.length, `${s.id}: ${n} places when one of the six steps goes up: the player ends standing free each time (${moved} moved, at most ${far.toFixed(1)} m)`, worst.slice(0, 8));
  ok(!stuck.length && walked > 5, `${s.id}: and walks away (${walked} tried with the real player)`, stuck.slice(0, 8)); ok(far < 5, `${s.id}: never far`, far);
}

// ---- 2. a guest, and an old save
const spots = ops.sites.map((s) => { const h = O.hutRoom(s, G), at = (lx, lz) => [h.x + lx * Math.cos(h.rot) + lz * Math.sin(h.rot), h.z - lx * Math.sin(h.rot) + lz * Math.cos(h.rot)]; set(['jetty']); const q = [at(1.8, 0), at(-0.8, 1.2), at(0, -1.4), at(0.4, -0.3)].filter(([x, z]) => free(x, z)); return { s, q }; });
{ const e = []; let n = 0;
  for (const { s, q } of spots) for (const [x, z] of q) {
    set(['jetty']); const host = (b) => encodeOutposts(O.cleanOutposts(save(b)).sites), was = Object.getOwnPropertyDescriptor(coopHub, 'inst'), hub = { mode: 'guest', hostW: () => sent, publish() {} }; let sent = host(['jetty']); Object.defineProperty(coopHub, 'inst', { get: () => hub, configurable: true });
    ops.update(2, 0, { x, z }); stand(x, z); sent = host(['jetty', 'hut']); ops.update(2, 0, { x, z }); for (let i = 0; i < 20; i++) R.step(); n++; if (!ops.has(s.id, 'hut')) e.push([s.id, 'the build did not arrive']); const w = wrong(); if (w) e.push([s.id, w]); Object.defineProperty(coopHub, 'inst', was); ops.update(2, 0, { x, z }); }
  ok(!e.length && n > 12, `a guest standing where the host's hut goes up: free each time (${n} places)`, e.slice(0, 6)); }
{ const e = []; let n = 0;
  for (const { s, q } of spots) for (const [x, z] of q) {
    set(['jetty']); stand(x, z); const at = P.position.clone(); P.position.set(5000, 0, 5000); state.g.outposts = O.cleanOutposts(save(ALL)); state.emit('load', state.g); stand(x, z, at.y); P.position.copy(at); ops.update(0.016, 0, { x, z }); for (let i = 0; i < 20; i++) R.step(); n++; const w = wrong(); if (w) e.push([s.id, w]); }
  ok(!e.length && n > 12, `an old save that stands inside a new wall or under a new floor: put right after the load (${n} places)`, e.slice(0, 6)); }

// ---- 3. left alone
{ const { s, q: [[x, z]] } = spots.find((k) => k.s.id === 'lee-berth'), q = [s.door.x + Math.sin(s.a + Math.PI) * 14, s.door.z + Math.cos(s.a + Math.PI) * 14];
  set(['jetty']); stand(...q); const a = P.position.clone(); P.velocity.set(1, 0, 1); ops.build(s.id, 'hut'); ops.update(0.016, 0, { x, z }); ok(P.position.equals(a) && P.velocity.x === 1, 'someone well clear of it is not touched');
  const left = []; for (const m of ['helm', 'dive']) { set(['jetty']); P.setMode(m, { x, z, facing: 0 }); const c = P.position.clone(); ops.build(s.id, 'hut'); ops.update(0.016, 0, { x, z }); if (P.mode !== m || !P.position.equals(c)) left.push([m, P.mode]); } ok(!left.length, 'at the helm and diving: left alone', left);
  let held = true; Object.defineProperty(state, 'worldHeld', { get: () => held, configurable: true }); set(['jetty', 'hut']); stand(x, z, G(x, z)); P.position.y = G(x, z); const b = P.position.clone(); ops.update(0.016, 0, { x, z }); const waits = P.position.equals(b); held = false; ops.update(0.016, 0, { x, z }); for (let i = 0; i < 20; i++) R.step(); ok(waits && !wrong(), 'a load the world still waits for: nothing moves before the player is placed, then they are put right', wrong());
}
{ const e = []; for (const s of ops.sites) { set(ALL.slice(0, 2)); const h = O.hutRoom(s, G), fy = O.outpostWalk(s, ['hut'], G)[0].y, x = h.x + 0.6 * Math.cos(h.rot) - 0.6 * Math.sin(h.rot), z = h.z - 0.6 * Math.sin(h.rot) - 0.6 * Math.cos(h.rot); stand(x, z, fy); const a = P.position.clone(); ops.build(s.id, 'store'); ops.update(0.016, 0, { x, z }); if (Math.hypot(P.position.x - a.x, P.position.z - a.z) > 0.01 || Math.abs(P.position.y - fy) > 0.1) e.push([s.id, P.position.y - fy]); } ok(!e.length, 'standing in the hut when another step goes up: you stay where you are', e); }
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
