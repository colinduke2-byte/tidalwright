// How smoothly a friend sees the host's boat, and the host the friend aboard, through the real net.js (lag 80 +- 20 ms), in node:
// two workers, each with the real player, boat and crew, 30 steps a second of real time for 14 s.
//   node --import ./tests/zone/on-index.mjs tests/coop/smooth-node.mjs
// The boat on the friend's screen may not change its step from one frame to the next by more than 6 cm, 95 of 100 times; the friend's
// body on the host's deck, walking a circle, likewise by 4 cm. (The machine may be busy: the 95th part leaves out its pauses.)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
if (!isMainThread) {
  globalThis.location = { search: '?net=local&lag=80&jit=20' };
  const { playerRig } = await import('../move/node-rig.mjs'); globalThis.window ??= globalThis; window.addEventListener ??= () => {}; window.removeEventListener ??= () => {};
  const { createNet } = await import('../../net.js'), { createCrew } = await import('../../crew.js'), RP = await import('../../remote-players.js');
  const R = await playerRig(), { boat, player } = R; R.moor(200, -300); R.hold = null;
  const net = await createNet({ palettes: { islander: 1 } }), w = { hs: ['x'.repeat(60), 'y'.repeat(60), 'z'.repeat(60)], home: { lv: { a: 1 }, s: 'h'.repeat(60) } }, crew = createCrew({ net, boat, player, w });
  parentPort.on('message', async (m) => {
    if (m === 'host') { const r = await net.host({ name: 'A' }); parentPort.postMessage(r.code); return; }
    if (m[0] === 'join') { const r = await net.join(m[1], { name: 'B' }); parentPort.postMessage(r); return; }
    const host = workerData.host, dt = 1 / 30, K = { keys: new Set(), pressed: new Set() }, B = [], F = []; let t = R.t, next = performance.now(), late = 0;
    if (host) player.setMode('helm'); 
    for (let i = 0; i < 420; i++) {
      t += dt; R.ocean.update(t, boat.position); crew.update(dt, t, K);
      if (!host) { if (i === 40) crew.standAt(0, 0); if (i > 90 && player.mode === 'crew') { const a = i * 0.05; crew.debug.my.lx = 0.5 * Math.cos(a); crew.debug.my.lz = 0.5 * Math.sin(a); } net.setPresence({ pl: RP.localAvatarState(player, null) }); }
      net.update(dt);
      if (i > 150) { B.push([boat.position.x, boat.position.z]); for (const [k, e] of crew.debug.rigs) if (k !== 'self' && e.rig.root.visible) F.push([e.x, e.z]); }
      next += 1000 * dt; const q = next - performance.now(); if (q > 0) await new Promise((r) => setTimeout(r, q)); else if (q < -15) { late++; next = performance.now(); }
    }
    const jerk = (P) => { const d = []; for (let i = 2; i < P.length; i++) d.push(Math.abs(Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) - Math.hypot(P[i - 1][0] - P[i - 2][0], P[i - 1][1] - P[i - 2][1]))); d.sort((a, b) => a - b); return d.length ? [d[Math.floor(d.length * 0.5)], d[Math.floor(d.length * 0.95)], d[d.length - 1]].map((v) => +(v * 100).toFixed(2)) : null; };
    const len = (P) => P.length ? +Math.hypot(P[P.length - 1][0] - P[0][0], P[P.length - 1][1] - P[0][1]).toFixed(1) : 0;
    parentPort.postMessage({ boat: jerk(B), went: len(B), friend: jerk(F), seen: F.length, late, stats: { ...net.stats }, mode: net.mode, slim: net.slim });
  }); parentPort.postMessage('ready');
} else {
  let fails = 0; const ok = (n, c, i = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${JSON.stringify(i)}`); };
  const mk = (host) => { const W = new Worker(new URL(import.meta.url), { workerData: { host } }), q = [], wait = []; W.on('error', (e) => { console.log('FAIL worker', e.stack); process.exit(1); }); W.on('message', (m) => (wait.length ? wait.shift()(m) : q.push(m))); return { W, got: () => new Promise((r) => (q.length ? r(q.shift()) : wait.push(r))) }; };
  const A = mk(true), B = mk(false); await A.got(); await B.got(); A.W.postMessage('host'); const code = await A.got(); B.W.postMessage(['join', code]); const j = await B.got(); ok('joined', j.ok, j.reason || '');
  A.W.postMessage(['run']); B.W.postMessage(['run']); const [a, b] = await Promise.all([A.got(), B.got()]);
  console.log('change of step, cm (half the frames, 95 of 100, worst): host sees own boat', a.boat, 'guest sees it', b.boat, '; host sees the friend walking', a.friend, '; late frames', a.late, b.late);
  console.log(`bytes a second: host ${a.stats.perSec} (${a.stats.sendRate} sends), guest ${b.stats.perSec} (${b.stats.sendRate} sends)`);
  ok('the boat moved', a.went > 5 && b.went > 5, [a.went, b.went]); ok("the host's boat glides on the friend's screen", b.boat && b.boat[1] < 6, b.boat);
  ok('the friend walks smoothly on the host\'s deck', a.friend && a.seen > 100 && a.friend[1] < 4, [a.seen, a.friend]);
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
}
