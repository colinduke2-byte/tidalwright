// The townsfolk's day in Node (no browser): the port of folk-props.mjs, with a clock that runs.
//   node --import ./tests/zone/on-index.mjs tests/town/folk-day-node.mjs [verbose]      about 30 s. Prints PASS / FAIL rows, exits 1 on a FAIL.
// The town is built on the game's own ground with a stub state whose clock advances, the camera stands more than 90 m off (no
// pose maths), and town.update runs whole game days at 0.5 s steps. Counted: samples where somebody stands in an obstacle, in a
// house box or in another person, stops on a spot used with E (job board, chandlery, telescope), is stuck on a walk, or floats.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W;
const { createTown, FOLK } = await import('../../town.js');
const { frameBudget } = await import('../../lod.js');
const { DAY_SECONDS } = await import('../../state.js');
const VERB = process.argv.includes('verbose'), DT = 0.5;
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });

/** A town of its own: the game around it is stubs, but the clock, the weather, the player, the boat and the events are real enough. */
function makeTown() {
  const on = {}, g = { found: {}, time: 0, day: 1 };
  const base = { g, hour: () => g.time / DAY_SECONDS * 24, addInteractable: (o) => o, paused: false, on: (e, f) => { (on[e] ||= []).push(f); return () => {}; }, emit: (e, ...a) => { for (const f of on[e] ?? []) f(...a); } };
  const state = new Proxy(base, { get: (t, k) => (k in t ? t[k] : stub()) });
  const weather = { state: { rain: 0, storm: 0, kind: 'calm' } }, player = { mode: 'walk', position: new THREE.Vector3() }, boat = { position: new THREE.Vector3(), heading: 0, speed: 0 };
  const camera = new THREE.PerspectiveCamera();
  globalThis.__tw = { weather };
  const world = Object.create(W); world.__townInstalled = false;   // each town wraps the ground for itself
  const T = createTown({ scene: new THREE.Scene(), world, state, player, boat, camera, cam: null, net: null, get: (k) => (k === 'weather' ? weather : null) });
  T.install();
  return { T, state, g, weather, player, boat, camera, world, t: 0 };
}
const setHour = (S, day, h) => { S.g.day = day; S.g.time = h / 24 * DAY_SECONDS; };
function build(S, day, h) {
  setHour(S, day, h);
  const L = S.T.computeLayout(), q = L.spots.quayRoot;
  S.player.position.set(L.centre.x + 200, 0, L.centre.z + 200); S.camera.position.set(L.centre.x + 200, 30, L.centre.z + 200);
  for (let n = 0; !S.T.built && n < 4000; n++) { frameBudget.begin(20); S.T.update(1 / 60); }
  void q; return L;
}
const step = (S, dt = DT) => { S.t += dt; S.g.time += dt; if (S.g.time >= DAY_SECONDS) { S.g.time -= DAY_SECONDS; S.g.day++; } S.T.update(dt, S.t); };
const near = (L, x, z) => { let b = '?', bd = 7; for (const k in L.spots) { const d = Math.hypot(L.spots[k].x - x, L.spots[k].z - z); if (d < bd) { bd = d; b = k; } } return b; };
/** Run `secs` of game time and count what is wrong; each(S, i) before every step. */
function watch(S, secs, each = null, out = null) {
  const F = S.T.folk, L = S.T.layout, P = S.T.parts, obs = P.obstacles, boxes = P.boxes;
  out ??= { steps: 0, inObs: {}, inBox: {}, pair: {}, atSpot: {}, float: {}, stuck: {}, log: {}, sat: {}, hash: 0, outdoors: 0 };
  const add = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
  const last = F.map((f) => ({ x: f.x, z: f.z, t: 0 }));
  const prot = [['board', L.boardAt], ['chandlery', L.spots.chandlery], ['telescope', L.look && L.look.tel]].filter((q) => q[1]);
  for (let i = 0; i < secs / DT; i++) {
    if (each) each(S, i);
    step(S); out.steps++;
    for (let k = 0; k < F.length; k++) {
      const f = F[k], id = f.d.id, h = S.state.hour();
      out.hash = (Math.imul(out.hash, 31) + Math.round(f.x * 1000) + Math.round(f.z * 1000) * 7 + (f.inside ? 1 : 0)) | 0;
      const place = f.inside ? 'in' : f.path.length ? 'walk' : near(L, f.x, f.z), act = f.fa.want ?? '-', lg = (out.log[id] ||= []);
      const key = place === 'walk' || place === 'in' ? place : place + ':' + (act === 'listen' ? 'talk' : act);
      if (!lg.length || lg[lg.length - 1][1] !== key) lg.push([h, key]);
      if (f.inside) { last[k].t = 0; continue; }
      out.outdoors++;
      if ((act === 'sit' || act === 'eat') && !f.path.length) add(out.sat, h < 16 ? 'day' : 'evening');
      const seated = act === 'sit' || act === 'eat', door = f.st === 'toDoor' || f.st === 'leaving' || (f.path[0] && f.path[0].tight);
      if (!f.path.length && f.S.speed < 0.3) for (const [n, u] of prot) if (Math.hypot(f.x - u.x, f.z - u.z) < 2.15) add(out.atSpot, id + '@' + n);
      if (!door) for (const b of boxes) { const cs = Math.cos(b.rot), sn = Math.sin(b.rot), dx = f.x - b.x, dz = f.z - b.z; if (Math.abs(dx * cs - dz * sn) < b.hw - 0.05 && Math.abs(dx * sn + dz * cs) < b.hd - 0.05) { add(out.inBox, id + '@' + near(L, f.x, f.z)); if (VERB) console.log('  wall', id, clock(h), f.st, 'legs', f.path.length, 'in by', Math.min(b.hw - Math.abs(dx * cs - dz * sn), b.hd - Math.abs(dx * sn + dz * cs)).toFixed(2), 'box', (b.hw * 2).toFixed(1), (b.hd * 2).toFixed(1)); break; } }
      if (!seated && !(f.path[0] && f.path[0].tight)) for (const o of obs) if (Math.hypot(f.x - o.x, f.z - o.z) < o.r - 0.05) { add(out.inObs, id + (f.path.length ? '>' : '@') + near(L, f.x, f.z)); break; }
      const dy = f.y - S.world.walkHeight(f.x, f.z); if (Math.abs(dy) > 0.3 && !door && !Object.values(L.doors).some((D) => { const ex = f.x - D.x, ez = f.z - D.z; return Math.abs(ex * D.nz - ez * D.nx) < 1.3 && ex * D.nx + ez * D.nz < D.stair; })) add(out.float, id);   // (a doorstep is climbed)
      const q = last[k]; if (!f.path.length || Math.hypot(f.x - q.x, f.z - q.z) > 0.5) { q.x = f.x; q.z = f.z; q.t = 0; } else if ((q.t += DT) > 8) add(out.stuck, id + '@' + near(L, f.x, f.z));
      for (let j = k + 1; j < F.length; j++) { const e = F[j]; if (!e.inside && Math.hypot(f.x - e.x, f.z - e.z) < 0.35) add(out.pair, id + (f.path.length || e.path.length ? '>' : '+') + e.d.id); }
    }
  }
  return out;
}
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const clock = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;
const tell = (o) => { for (const id in o.log) console.log('  ' + id.padEnd(9) + o.log[id].filter((e) => e[1] !== 'walk').map(([h, k]) => clock(h) + ' ' + k).join(', ')); };
const clean = (o, name) => {
  ok(!sum(o.atSpot), `${name}: nobody stops on a spot used with E`, o.atSpot);
  ok(sum(o.inObs) + sum(o.pair) <= 10, `${name}: nobody stands in a prop or in another person (at most 10 samples)`, { obs: o.inObs, pair: o.pair });
  ok(!sum(o.inBox), `${name}: nobody is in a wall`, o.inBox);
  ok(!sum(o.float), `${name}: nobody floats`, o.float);
  ok(!sum(o.stuck), `${name}: nobody is stuck on a walk`, o.stuck);
};

// ---- a whole day, from before the first is up to after the last is in bed
const A = makeTown(); build(A, 3, 4.8);
ok(A.T.built && FOLK.length === A.T.folk.length && A.T.folk.every((f) => f.rig), 'the town and its people are built');
const day = watch(A, DAY_SECONDS);
if (VERB) tell(day);
clean(day, 'a day');
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
