// Docking: a saved mooring after Continue (Phase 14 follow-up, wip/p14-deckfollow), in node with the game's own docking.js and
// boat, on a stand-in world and town (no browser).
//   node --import ./tests/zone/on-index.mjs tests/dock/held-node.mjs
// A boat saved moored at Gullhaven's quay used to read "not moored" for the seconds after Continue until the town was built.
//   laid    the quay is laid out as the save loads (world.ensureWalkAt, as a save made standing on it does): she is made fast
//           on the first frame, at her saved berth, where she lay
//   late    her berth comes a few seconds later: meanwhile she reads moored (status Moored, info phase 'held', her berth),
//           cannot anchor, is not offered the lines, and does not move; then she is made fast
//   gone    her berth never comes: after DOCK.loadWait she is let go and the save's mooring is cleared, as before
// Prints ALL PASS or exits 1.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const DK = await import('../../docking.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };

const QUAY = { root: { x: 0, z: 0 }, dv: [0, 1], len: 40, y: 1.2 };   // a stone quay running north, as town.js lays it out
function setup() {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  const world = { islands: [], groundAt: () => -12, dock: null, ensured: 0, ensureWalkAt() { this.ensured++; if (this.layOnEnsure) town.layout = { quay: QUAY }; return 0; } };
  const boat = createBoat(scene, ocean, { groundAt: () => -12, spawn: { x: 20, z: 20, heading: 0 } });
  const town = { layout: { quay: QUAY } };
  const L = {}, state = { g: { dock: null }, on(k, f) { (L[k] ||= []).push(f); }, emit(k, a) { for (const f of L[k] || []) f(a); } };
  const player = { mode: 'helm', prompt: '', said: [], say(t) { this.said.push(t); }, position: new THREE.Vector3() };
  const D = DK.createDocking({ scene, world, boat, player, ocean, state, town: () => town });
  let t = 0;
  const frame = (dt = 1 / 30, input = { rudder: 0, trim: 0 }) => { t += dt; player.prompt = ''; if (player.onNear) player.onNear(); boat.update(dt, t, input); D.update(dt, t, null); };
  return { world, boat, town, state, player, D, frame, ocean };
}
// Moor at the quay's right-hand berth the way a player does (alongside, slowly, E), and keep the save's record.
function mooredRecord() {
  const S = setup(), { D, boat, frame } = S, B = D.berths().find((b) => b.id === 'gull:r'), H = DK.hullFor(0), st = boat.debug.st;
  let a = B.a1 - 4;
  const place = () => { const th = Math.atan2(B.ax, B.az) + 0.05, d = H.bmax + 1.0, cx = B.ox + B.ax * a + B.nx * d, cz = B.oz + B.az * a + B.nz * d;
    boat.position.set(cx - Math.sin(th) * H.zm, 0, cz - Math.cos(th) * H.zm); boat.heading = th; boat.speed = 0.3; st.lee = 0; st.yawRate = 0; };
  place(); frame();
  for (let k = 0; k < 40 && !D.candidate; k++) { a -= 0.5; place(); frame(); }
  const r = D.tryMoor();
  for (let k = 0; k < 600; k++) frame();
  return { rec: S.state.g.dock, ok: r.ok && D.moored && D.info().phase === 'fast', x: boat.position.x, z: boat.position.z, h: boat.heading };
}
const R = mooredRecord();
ok(R.ok && R.rec && R.rec.id === 'gull:r', 'a boat made fast at the quay saves her mooring', R.rec);

// A fresh page: the town not laid out yet, then the save loads (state 'load') with the boat where she was saved.
function freshLoad({ layOnEnsure }) {
  const S = setup(); S.town.layout = null; S.world.layOnEnsure = layOnEnsure;
  S.boat.position.set(R.x, 0, R.z); S.boat.heading = R.h; S.boat.speed = 0;
  S.state.g = { dock: { ...R.rec } }; S.state.emit('load', S.state.g);
  return S;
}
{ // laid: the quay is laid out as she loads
  const S = freshLoad({ layOnEnsure: true }); S.frame();
  const I = S.D.info();
  ok(S.D.moored && I.phase === 'fast' && I.berth === 'gull:r' && S.world.ensured === 1, 'laid: made fast at her berth on the first frame after Continue', { phase: I.phase, berth: I.berth, ensured: S.world.ensured });
  let far = 0; for (let k = 0; k < 300; k++) { S.frame(); far = Math.max(far, Math.hypot(S.boat.position.x - R.x, S.boat.position.z - R.z)); }
  ok(S.D.moored && far < 0.5, 'laid: she stays fast where she lay', far.toFixed(3) + ' m');
}
{ // late: her berth is laid out 3 s after the load
  const S = freshLoad({ layOnEnsure: false }), wind = { rudder: 0.6, trim: 1 };
  let always = true, anchorRefused = null, status = new Set(), phases = new Set(), offered = false, far = 0;
  for (let k = 0; k < 90; k++) {
    S.frame(1 / 30, wind);
    if (!S.D.moored) always = false;
    status.add(S.boat.status); phases.add(S.D.info().phase + ':' + S.D.info().berth);
    if (/throw the lines/.test(S.player.prompt)) offered = true;
    far = Math.max(far, Math.hypot(S.boat.position.x - R.x, S.boat.position.z - R.z));
    if (k === 30) anchorRefused = S.boat.setAnchor(true);
  }
  ok(always && S.D.held, 'late: while her berth is being laid out she reads moored, every frame', [...phases]);
  ok(status.size === 1 && status.has('Moored'), 'late: her status line reads Moored meanwhile', [...status]);
  ok(anchorRefused && anchorRefused.ok === false && S.boat.anchorState === 'up', 'late: the anchor cannot go down meanwhile', anchorRefused);
  ok(!offered && S.D.tryMoor().ok && !S.D.info().lines, 'late: she is not offered the lines meanwhile', S.player.prompt);
  ok(far < 0.05, 'late: she does not move meanwhile, helm and sheet or not', far.toFixed(4) + ' m');
  S.town.layout = { quay: QUAY };
  let fast = -1; for (let k = 0; k < 60 && fast < 0; k++) { S.frame(); if (S.D.info().phase === 'fast') fast = k; }
  ok(fast >= 0 && fast <= 35 && S.D.info().berth === 'gull:r' && !S.D.held, 'late: once the quay exists she is made fast at her berth', `${fast} frames`);
}
{ // gone: her berth never comes
  const S = freshLoad({ layOnEnsure: false });
  for (let k = 0; k < 30; k++) S.frame(); const early = S.D.moored;
  for (let k = 0; k < (DK.DOCK.loadWait + 2) * 10; k++) S.frame(0.1);
  ok(early && !S.D.moored && !S.D.held && S.state.g.dock === null && S.boat.status !== 'Moored', 'gone: after the wait she is let go and the saved mooring cleared', { early, dock: S.state.g.dock, status: S.boat.status });
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
