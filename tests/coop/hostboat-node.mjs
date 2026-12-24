// How the host's boat moves on a friend's screen over a slow, uneven line (node only, no clock of the machine: the same every run):
//   node --import ./tests/zone/on-index.mjs tests/coop/hostboat-node.mjs
// The real crew.js on both sides; between them a line that sends the host's snapshot every 55 ms and delivers it late, unevenly and not
// always, and each side drawing 60 frames a second. The host sails at 5 m/s and weaves. Measured on the friend's side: how much the boat's
// step changes from one frame to the next (as if she were pushed), 99 frames in 100 and the worst, the frames in which she goes backwards, and
// how far behind she is drawn. A smooth picture may be late; it may not stutter.
globalThis.window ??= globalThis; window.addEventListener ??= () => {}; window.removeEventListener ??= () => {};
const THREE = await import('three');
const { createCrew } = await import('../../crew.js');
let fails = 0; const ok = (n, c, i = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${JSON.stringify(i)}`); };
const wire = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'number' && !Number.isInteger(x) ? Math.round(x * 100) / 100 : x)));   // (net.js: two decimals)
const boatOf = () => ({ position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0, sheet: 0.5, sail: 1, reef: 0, yawRate: 0, anchored: false, autoTrim: true, tune: {}, debug: { st: { yawRate: 0, hoist: 1, kick: 0 } }, puppet: null, crewed: true, hoist: 1, boomAngle: 0, heel: 0, awa: 0, aws: 5, update() {}, group: new THREE.Group() });
const playerOf = (mode) => ({ mode, position: { x: 0, y: 0, z: 0 }, seat: { x: 0, z: 0 }, facing: 0, say() {}, setMode(m) { this.mode = m; }, onInteract: null, onNear: null });
function run({ lag, jit, loss, burst = 0, secs = 90, seed = 5 }) {
  let s = seed; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const H = boatOf(), Gb = boatOf(), w = {}, line = []; let got = { w: {} }, now = 0, lastSent = -1, out = 0;
  const base = { available: true, stats: {}, on() {}, onRequest() {}, setPresence() {}, request() { return 1; }, peers: () => [], frame: () => ({ rg: 'home', ox: 0, oz: 0 }), hostFrame: () => ({ rg: 'home', ox: 0, oz: 0 }) };
  const mk = (mode, boat, hp, w2) => createCrew({ net: { ...base, mode, selfPeer: mode, hostPresence: hp }, boat, player: playerOf('walk'), w: w2 });
  const host = mk('host', H, () => ({ w }), w), guest = mk('guest', Gb, () => got, null), K = { keys: new Set(), pressed: new Set() }, dt = 1 / 60;
  const P = guest.debug.P, seen = [], track = []; let sentAt = -1;
  for (let i = 0; i < secs * 60; i++) {
    now += dt; H.yawRate = H.debug.st.yawRate = 0.35 * Math.sin(now * 0.8); H.heading += H.yawRate * dt; H.speed = 5 + 0.8 * Math.sin(now * 0.5);
    H.position.x += Math.sin(H.heading) * H.speed * dt; H.position.z += Math.cos(H.heading) * H.speed * dt; host.update(dt, now, K); track.push([H.position.x, H.position.z]);
    if (now - lastSent >= 0.055) { lastSent = now; if (burst && rnd() < 0.004) out = now + burst; if (rnd() >= loss && now >= out) line.push({ at: now + (lag + (rnd() * 2 - 1) * jit) / 1000, sent: now, m: wire({ w }) }); }
    line.sort((a, b) => a.at - b.at); while (line.length && line[0].at <= now) { const q = line.shift(); if (q.sent > sentAt) { sentAt = q.sent; got = q.m; } }   // (latest wins, as in net.js)
    guest.update(dt, now, K); if (i > 600 && guest.debug.G.has) seen.push([P.x, P.z, P.h, i]);
  }
  const d = [], late = []; let back = 0; const turn = [];
  for (let i = 2; i < seen.length; i++) { const [a, b, c] = [seen[i - 2], seen[i - 1], seen[i]], ux = c[0] - b[0], uz = c[1] - b[1]; d.push(100 * Math.hypot(ux - (b[0] - a[0]), uz - (b[1] - a[1]))); if (ux * Math.sin(c[2]) + uz * Math.cos(c[2]) < 0) back++;
    turn.push(Math.abs((c[2] - b[2]) - (b[2] - a[2])) * 57.3);
    if (i % 30 === 0) { let best = 0, bd = 1e9; for (let k = 0; k < 90; k++) { const t = track[c[3] - k]; if (!t) break; const e = Math.hypot(t[0] - c[0], t[1] - c[1]); if (e < bd) { bd = e; best = k; } } late.push(best * dt * 1000); } }
  const q = (a, f) => +a.sort((x, y) => x - y)[Math.floor(a.length * f)].toFixed(2);
  return { p99: q(d, 0.99), worst: q(d, 0.9999), turn99: q(turn, 0.99), back, frames: d.length, late: Math.round(q(late, 0.5)) };
}
for (const [name, o, p99, worst, late] of [
  ['100 ms, 20 either way', { lag: 100, jit: 20, loss: 0 }, 0.5, 1, 260], ['200 ms, 50 either way, 3 in 100 lost', { lag: 200, jit: 50, loss: 0.03 }, 0.8, 1.2, 440],
  ['300 ms, 80 either way, 5 in 100 lost', { lag: 300, jit: 80, loss: 0.05 }, 1, 1.5, 600], ['150 ms with gaps of half a second', { lag: 150, jit: 30, loss: 0.02, burst: 0.5 }, 0.8, 2, 600]]) {
  const r = run(o); ok(`${name}: her step changes by under ${p99} cm 99 times in 100, ${worst} cm at worst, never backwards, no more than ${late} ms behind`, r.p99 < p99 && r.worst < worst && r.back === 0 && r.late <= late, r);
}
{ // the harbour tug has her (tow.js holds her by boat.puppet): opening the game to friends, and closing it, does not end the tow
  const B = boatOf(), net = { mode: 'solo', selfPeer: 'me', available: true, stats: {}, on() {}, onRequest() {}, setPresence() {}, request() { return 1; }, peers: () => [], hostPresence: () => null, frame: () => ({ rg: 'home', ox: 0, oz: 0 }), hostFrame: () => null };
  const c = createCrew({ net, boat: B, player: playerOf('helm'), w: {} }), K = { keys: new Set(), pressed: new Set() }, tow = { x: 0, z: 0, h: 0, spd: 1, towed: true };
  let t = 0; const go = (m) => { net.mode = m; for (let i = 0; i < 5; i++) c.update(1 / 60, t += 1 / 60, K); };
  go('solo'); B.puppet = tow; go('host'); const a = B.puppet === tow; go('solo'); ok('a tow under way goes on when the game is opened to friends and when it is closed', a && B.puppet === tow, [a, B.puppet === tow]);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
