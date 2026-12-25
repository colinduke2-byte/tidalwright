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
const VERB = process.argv.includes('verbose');
let DT = 0.5;      // s a step; the storm drills run finer (they hurry)
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });

const GROUND = Object.fromEntries(['walkHeight', 'obstaclesNear', 'boxesNear', 'ensureWalkAt'].map((k) => [k, W[k]]));
/** A town of its own: the game around it is stubs, but the clock, the weather, the player, the boat and the events are real enough. */
function makeTown() {
  const on = {}, g = { found: {}, time: 0, day: 1 };
  const base = { g, hour: () => g.time / DAY_SECONDS * 24, addInteractable: (o) => o, paused: false, on: (e, f) => { (on[e] ||= []).push(f); return () => {}; }, emit: (e, ...a) => { for (const f of on[e] ?? []) f(...a); } };
  const state = new Proxy(base, { get: (t, k) => (k in t ? t[k] : stub()) });
  const weather = { state: { rain: 0, storm: 0, kind: 'calm' } }, player = { mode: 'walk', position: new THREE.Vector3() }, boat = { position: new THREE.Vector3(), heading: 0, speed: 0 };
  const camera = new THREE.PerspectiveCamera();
  globalThis.__tw = { weather };
  const world = Object.create(W); world.__townInstalled = false;   // each town wraps the ground for itself (in properties of its own: set through W, each town's paving came to lie on the last one's)
  for (const k of ['walkHeight', 'obstaclesNear', 'boxesNear', 'ensureWalkAt']) Object.defineProperty(world, k, { value: GROUND[k], writable: true, configurable: true });
  const T = createTown({ scene: new THREE.Scene(), world, state, player, boat, camera, cam: null, net: null, get: (k) => (k === 'weather' ? weather : null) });
  T.install();
  return { T, state, g, weather, player, boat, camera, world, t: 0 };
}
const setHour = (S, day, h) => { S.g.day = day; S.g.time = h / 24 * DAY_SECONDS; };
function build(S, day, h) {
  setHour(S, day, h);
  const L = S.T.computeLayout();
  S.player.position.set(L.centre.x + 200, 0, L.centre.z + 200); S.camera.position.set(L.centre.x + 200, 30, L.centre.z + 200);
  for (let n = 0; !S.T.built && n < 4000; n++) { frameBudget.begin(20); S.T.update(1 / 60); }
  for (let i = 0; i < 16; i++) S.T.update(1 / 60);   // the people are placed one a frame
  return L;
}
const step = (S, dt = DT) => { S.t += dt; S.g.time += dt; if (S.g.time >= DAY_SECONDS) { S.g.time -= DAY_SECONDS; S.g.day++; } S.T.update(dt, S.t); };
const near = (L, x, z) => { let b = '?', bd = 7; for (const k in L.spots) { const d = Math.hypot(L.spots[k].x - x, L.spots[k].z - z); if (d < bd) { bd = d; b = k; } } return b; };
/** Run `secs` of game time and count what is wrong; each(S, i) before every step. */
function watch(S, secs, each = null, out = null) {
  const F = S.T.folk, L = S.T.layout, P = S.T.parts, obs = P.obstacles, boxes = P.boxes;
  out ??= { steps: 0, inObs: {}, inBox: {}, pair: {}, atSpot: {}, float: {}, stuck: {}, log: {}, sat: {}, hash: 0, outdoors: 0 };
  const add = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
  const last = F.map((f) => ({ x: f.x, z: f.z, t: 0 }));
  const prot = [['board', L.boardAt], ['chandlery', L.spots.chandlery], ['telescope', L.look && L.look.tel], ['slip', L.spots.slip, 1.3], ['slipShed', L.spots.slipShed, 1.3], ['office', L.spots.office, 1.3]].filter((q) => q[1]);
  for (let i = 0; i < secs / DT; i++) {
    if (each) each(S, i);
    const t0 = performance.now(); step(S); const ms = performance.now() - t0; out.steps++; out.ms = (out.ms ?? 0) + ms; if (ms > (out.top ?? 0)) out.top = ms; if (ms > 4) out.slow = (out.slow ?? 0) + 1;
    for (let k = 0; k < F.length; k++) {
      const f = F[k], id = f.d.id, h = S.state.hour();
      out.hash = (Math.imul(out.hash, 31) + Math.round(f.x * 1000) + Math.round(f.z * 1000) * 7 + (f.inside ? 1 : 0)) | 0;
      const place = f.inside ? 'in' : f.path.length ? 'walk' : near(L, f.x, f.z), act = f.fa.want ?? '-', lg = (out.log[id] ||= []);
      const key = place === 'walk' || place === 'in' ? place : place + ':' + (act === 'listen' ? 'talk' : act);
      if (!lg.length || lg[lg.length - 1][1] !== key) lg.push([h, key]);
      if (f.inside) { last[k].t = 0; last[k].v = false; continue; } if (f.housed) out.housed = (out.housed ?? 0) + 1;
      { const q = last[k], hop = Math.hypot(f.x - (q.px ?? f.x), f.z - (q.pz ?? f.z)); if (q.v && DT === 0.5 && (hop + (q.hop ?? 0)) > (out.fast ?? 0)) { out.fast = hop + (q.hop ?? 0); out.fastWho = id + ' ' + clock(h) + ' ' + act; } q.hop = q.v ? hop : 0; q.v = true; q.px = f.x; q.pz = f.z; }   // m in the last second
      out.outdoors++;
      if ((act === 'sit' || act === 'eat') && !f.path.length) add(out.sat, h < 16 ? 'day' : 'evening');
      const seated = act === 'sit' || act === 'eat', door = f.st === 'toDoor' || f.st === 'leaving' || (f.path[0] && f.path[0].tight);
      if (!f.path.length && f.S.speed < 0.3) for (const [n, u, r = 2.15] of prot) if (Math.hypot(f.x - u.x, f.z - u.z) < r && !(n === 'office' && id === 'lamp'))   // (the lamp by the office is on Kitto's round; the office has no E of its own)
        add(out.atSpot, id + '@' + n);
      if (!door) for (const b of boxes) { const cs = Math.cos(b.rot), sn = Math.sin(b.rot), dx = f.x - b.x, dz = f.z - b.z; if (Math.abs(dx * cs - dz * sn) < b.hw - 0.05 && Math.abs(dx * sn + dz * cs) < b.hd - 0.05) { add(out.inBox, id + '@' + near(L, f.x, f.z)); if (VERB) console.log('  wall', id, clock(h), f.st, 'legs', f.path.length, 'in by', Math.min(b.hw - Math.abs(dx * cs - dz * sn), b.hd - Math.abs(dx * sn + dz * cs)).toFixed(2), 'box', (b.hw * 2).toFixed(1), (b.hd * 2).toFixed(1)); break; } }
      if (!seated && !(f.path[0] && f.path[0].tight)) for (const o of obs) if (Math.hypot(f.x - o.x, f.z - o.z) < o.r - 0.05) { add(out.inObs, id + (f.path.length ? '>' : '@') + near(L, f.x, f.z)); break; }
      const dy = f.y - S.world.walkHeight(f.x, f.z); if (Math.abs(dy) > 0.3 && !door && !Object.values(L.doors).some((D) => { const ex = f.x - D.x, ez = f.z - D.z; return Math.abs(ex * D.nz - ez * D.nx) < 1.3 && ex * D.nx + ez * D.nz < D.stair; })) add(out.float, id);   // (a doorstep is climbed)
      const q = last[k]; if (!f.path.length || Math.hypot(f.x - q.x, f.z - q.z) > 0.5) { q.x = f.x; q.z = f.z; q.t = 0; } else if ((q.t += DT) > 8) add(out.stuck, id + '@' + near(L, f.x, f.z));
      for (let j = k + 1; j < F.length; j++) { const e = F[j]; if (!e.inside && Math.hypot(f.x - e.x, f.z - e.z) < 0.35) { add(out.pair, id + (f.path.length || e.path.length ? '>' : '+') + e.d.id); if (VERB) console.log('  pair', clock(h), id, f.st, f.path.length, !!f.path[0]?.tight, e.d.id, e.st, e.path.length, !!e.path[0]?.tight, Math.hypot(f.x - e.x, f.z - e.z).toFixed(2)); } }
    }
  }
  return out;
}
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const clock = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;
const tell = (o) => { for (const id in o.log) console.log('  ' + id.padEnd(9) + o.log[id].filter((e) => e[1] !== 'walk').map(([h, k]) => clock(h) + ' ' + k).join(', ')); };
const clean = (o, name) => {
  ok(!sum(o.atSpot), `${name}: nobody stops on a spot used with E`, o.atSpot);
  const still = Object.entries(o.pair).filter(([k]) => k.includes('+')).reduce((a, [, n]) => a + n, 0), days = Math.max(1, o.steps * DT / DAY_SECONDS);
  ok((sum(o.inObs) + still) * DT <= 1.5, `${name}: nobody stands in a prop or in another person`, { obs: o.inObs, pair: o.pair });
  ok(sum(o.pair) * DT <= 10 * days, `${name}: people passing brush by each other for a moment at most (${(sum(o.pair) * DT).toFixed(1)} s in all; the day before this plan: 17 s)`);
  ok(sum(o.inBox) * DT < 0.5, `${name}: nobody is in a wall`, o.inBox);
  ok(!sum(o.float), `${name}: nobody floats`, o.float);
  ok(sum(o.stuck) * DT < 2, `${name}: nobody is stuck on a walk`, o.stuck);
};

// ---- the plan itself
const { PLAN, slotAt, slotPlace, slotKind, slotHour, TUNE } = await import('../../town-day.js');
{
  const A0 = makeTown(), L = A0.T.computeLayout(), bad = [];
  for (const F of FOLK) {
    const P = PLAN[F.id]; if (!P) { bad.push(F.id + ' has no plan'); continue; }
    for (let day = 1; day < 40; day++) for (let i = 0; i < P.length; i++) {
      const pl = slotPlace(F.id, i, day), k = slotKind(F.id, i, day);
      if (k === 'in' ? !(pl === 'home' || L.doors[pl]) : !L.spots[pl]) bad.push(`${F.id} ${i} ${pl}`);
      if (i && slotHour(F.id, i, day) <= slotHour(F.id, i - 1, day)) bad.push(`${F.id} day ${day} slot ${i} out of order`);
      if (i && k === 'in' && slotHour(F.id, i, day) > 15) bad.push(`${F.id} indoors late`);
    }
  }
  ok(!bad.length, 'every slot of every plan is a real place, in order', bad.slice(0, 5));
  const sig = (d) => FOLK.map((F) => PLAN[F.id].map((_, i) => slotPlace(F.id, i, d) + slotHour(F.id, i, d).toFixed(2)).join()).join();
  ok(sig(3) !== sig(4) && sig(3) === sig(3), 'two days differ, the same day is the same for everybody (no random numbers)');
}

// ---- a whole day, from before the first is up to after the last is in bed
const A = makeTown(), LA = build(A, 3, 4.8);
ok(A.T.built && FOLK.length === A.T.folk.length && A.T.folk.every((f) => f.rig), 'the town and its people are built');
let mk = 0, mkN = 0, talks = 0;
const byId = (S, id) => S.T.folk.find((f) => f.d.id === id);
const tally = (S) => { const h = S.state.hour(); if (h > 8.2 && h < 17) { mkN++; if (S.T.folk.some((f) => !f.inside && Math.hypot(f.x - LA.spots.market.x, f.z - LA.spots.market.z) < 9)) mk++; } for (const f of S.T.folk) if (f.fa.want === 'talk') talks++; };
const day = watch(A, DAY_SECONDS, tally);
if (VERB) { tell(day); console.log(`  a step: ${(day.ms / day.steps).toFixed(3)} ms on average, ${day.top.toFixed(1)} at most, ${day.slow ?? 0} over 4 ms`); }
clean(day, 'a day');
ok((day.sat.day || 0) * DT > 150 && (day.sat.evening || 0) * DT > 600, 'the benches are used at midday and in the evening (seconds sat)', { day: day.sat.day * DT, evening: day.sat.evening * DT });
ok(mk / mkN > 0.9, 'somebody is at the market nearly all of the working day', (mk / mkN * 100).toFixed(0) + ' %');
ok(talks * DT > 200, 'people talk (seconds of talking)', talks * DT);
ok(A.T.folk.every((f) => f.inside), 'everybody is indoors before dawn');
ok(Object.values(day.log).every((l) => new Set(l.map((e) => e[1])).size >= 5), 'everybody does several things in a day');
{ // what the browser tests ask for (tests/town/night.mjs, tests/barks/play.mjs): all fourteen out by 8:30 and in the forenoon, each in and out near their own hours, two or three about at ten in the evening, at a walk
  const isOut = (id, h) => { let k = 'in'; for (const [t, q] of day.log[id]) { if (day.log[id].indexOf(day.log[id].find((e) => e[0] === t)) > 0 && t < 4.8) break; if (t > h) break; k = q; } return k !== 'in'; }, count = (h) => FOLK.filter((F) => isOut(F.id, h)).length;
  ok(count(8.5) === 14 && count(11) === 14 && [2, 3].includes(count(22)), 'all fourteen are out at 8:30 and at 11, two or three at 22', [count(8.5), count(11), count(22)]);
  const off = FOLK.filter((F) => { const l = day.log[F.id], a = l.find((e) => e[1] !== 'in'), b = l.filter((e) => e[1] === 'in' && e[0] > 15)[0]; return !a || !b || Math.abs(a[0] - F.rise) > 0.5 || Math.abs(b[0] - F.bed) > 0.5; }).map((F) => F.id);
  ok(!off.length, 'each comes out at their rise and goes in at their bed, within half an hour', off);
  ok(day.fast < 1.6, 'nobody goes faster than a walk on a fair day (m/s)', day.fast.toFixed(2) + ' ' + day.fastWho);
}
const two = watch(A, DAY_SECONDS * 2); clean(two, 'two more days');
{ // the same day again in a town of its own: the same to the millimetre
  const S = makeTown(); build(S, 3, 4.8); const o = watch(S, DAY_SECONDS);
  ok(o.hash === day.hash, 'two runs of a day are identical', [o.hash, day.hash]);
}

// ---- a storm drill, at several hours: everybody in, seats empty, windows lit; then out again in ones and twos
const minutes = (s) => s / DAY_SECONDS * 24 * 60;
let S = A;
DT = 0.2;
for (const at of [9.5, 12.8, 16.4, 18.6]) {
  setHour(S, 6, at - 0.5); step(S); let w = watch(S, 25);
  const out0 = S.T.folk.filter((f) => !f.inside).length;
  S.weather.state = { rain: 0.9, storm: 0.8, kind: 'storm' };
  let inAt = -1; const lastIn = {};
  const each = (Q, i) => { for (const f of Q.T.folk) if (!f.inside) lastIn[f.d.id] = i * DT; if (inAt < 0 && Q.T.folk.every((f) => f.inside)) inAt = i * DT; };
  w = watch(S, 110, each, w);
  ok(inAt > 0 && minutes(inAt) <= 100, `storm at ${at}: all ${out0} who were out are indoors within 100 game minutes`, inAt > 0 ? `${inAt} s, ${minutes(inAt).toFixed(0)} game minutes` : S.T.folk.filter((f) => !f.inside).map((f) => f.d.id + ' ' + f.st));
  if (at < 18) ok(S.T.folk.every((f) => { const D = S.T.layout.doors[(f.door ?? S.T.layout.doors[f.d.home]).key]; return D.lit && D.inside > 0; }), `storm at ${at}: the houses they are in are lit and count them`);
  // easing: storm just under the threshold does not let them out, over is over
  S.weather.state = { rain: 0.6, storm: 0.45, kind: 'squall' }; const mid = watch(S, 15); ok(!mid.outdoors, `storm at ${at}: they wait until it has really eased`);
  S.weather.state = { rain: 0.1, storm: 0.1, kind: 'breezy' };
  const outAt = {}; w = watch(S, 130, (Q, i) => { for (const f of Q.T.folk) if (!f.inside && outAt[f.d.id] == null) outAt[f.d.id] = i * DT; }, w);
  const ts = Object.values(outAt).sort((a, b) => a - b), most = Math.max(0, ...ts.map((a) => ts.filter((b) => b >= a && b < a + 5).length));
  const want = S.T.folk.filter((f) => S.state.hour() < f.d.bed - 1.2 && f.kind !== 'in').length;
  ok(ts.length >= want && most <= 4, `storm at ${at}: they come out again, a few at a time`, { out: ts.length, want, first: ts[0], last: ts[ts.length - 1], mostIn5s: most });
  clean(w, `storm at ${at}`);
}
DT = 0.5;
{ // somebody spoken to on their way to a door stops, answers, and then goes in (they used to be gone at once)
  setHour(S, 6, 10.5); step(S); watch(S, 10); S.weather.state = { rain: 0.9, storm: 0.8, kind: 'storm' };
  let f = null; for (let i = 0; i < 40 && !f; i++) { step(S); f = S.T.folk.find((q) => q.st === 'toDoor' && q.path.length > 2) ?? null; }
  S.player.position.set(f.x + 1.5, f.y, f.z); f.it.use(); step(S); const stood = !f.inside && !f.path.length; watch(S, 3); const talks = !f.inside; S.player.position.set(LA.centre.x + 200, 0, LA.centre.z + 200); watch(S, 60);
  ok(stood && talks && f.inside, 'spoken to on the way to a door they stop and answer, then go in', [f.d.id, stood, talks, f.inside]);
  S.weather.state = { rain: 0, storm: 0, kind: 'calm' };
}
{ // the camera close by: poses, props and the shadows of a storm and a midday, every step
  watch(S, 60); setHour(S, 6, 12.6); step(S); const s = LA.spots.tavern; S.camera.position.set(s.x, 6, s.z + 6); let calls = 0;
  const { folkActs } = await import('../../folk-acts.js'); const sys = folkActs(S.T.folk[0].rig.root.parent.parent);
  for (let i = 0; i < 60; i++) { step(S, 0.05); sys.shadows.onBeforeRender(); calls = Math.max(calls, sys.stats.calls); }
  const near = S.T.folk.filter((f) => f.fa.drawn), m = new THREE.Matrix4();
  ok(near.length >= 4 && sys.shadows.visible && near.every((f) => { sys.shadows.getMatrixAt(f.fa.sh, m); return f.fa.sh < sys.shadows.count && Math.hypot(m.elements[12] - f.x, m.elements[14] - f.z) < 0.05; }), 'near by, everybody has a contact shadow at their feet', { near: near.length, calls, kinds: Object.keys(sys.meshes).filter((k) => sys.meshes[k].im.visible) });
  ok(near.some((f) => f.fa.want === 'eat' && f.fa.on.bowl), 'and a bowl at midday');
  S.camera.position.set(LA.centre.x + 200, 30, LA.centre.z + 200); step(S);
}
{ // built in the middle of a storm, and a night slept
  const Q = makeTown(); Q.weather.state = { rain: 0.9, storm: 0.8, kind: 'storm' }; build(Q, 4, 11); step(Q);
  ok(Q.T.folk.every((f) => f.inside), 'a town built in a storm has everybody indoors');
  Q.weather.state = { rain: 0, storm: 0, kind: 'calm' }; watch(Q, 150); ok(Q.T.folk.filter((f) => !f.inside).length >= 10, 'and out they come');
  setHour(Q, 5, 2); step(Q); ok(Q.T.folk.filter((f) => !f.inside).length === 0, 'the clock jumps to the small hours: everybody is in bed');
  setHour(Q, 5, 11); step(Q); ok(Q.T.folk.filter((f) => !f.inside).length >= 10, 'and to the forenoon: they are at their work');
  // rain alone: nobody sits outside
  Q.weather.state = { rain: 0.5, storm: 0.2, kind: 'squall' }; setHour(Q, 5, 12.2); step(Q); const r = watch(Q, 60); ok(!sum(r.sat) && r.outdoors > 600, 'rain alone: they carry on, but nobody sits outside', r.sat); clean(r, 'rain');
}

// ---- they notice you
S = makeTown(); const L = build(S, 7, 10.7); watch(S, 20);
const still = (S) => S.T.folk.filter((f) => !f.inside && !f.path.length && f.fa.want !== 'sit' && f.fa.want !== 'eat');
const fine = (S, secs, each) => { for (let i = 0; i < secs * 20; i++) { step(S, 0.05); if (each) each(i / 20); } };
{
  const m = byId(S, 'morwenna'), seen = { look: 0, max: 0, nod: 0, wave: 0, meet: 0 };
  const walkTo = (d, a = 0) => { const y = m.yaw + a; S.player.position.set(m.x + Math.sin(y) * d, m.y, m.z + Math.cos(y) * d); };
  walkTo(30); fine(S, 2); const quiet = m.look; let was = 0;
  walkTo(4, 0.9); fine(S, 14, () => { if (m.lookT > 0) seen.look++; seen.max = Math.max(seen.max, Math.abs(m.fa.lookY)); if (m.nodT > 0 && was <= 0) seen.nod++; was = m.nodT; if (m.fa.want === 'wave') seen.wave++; });
  ok(quiet === 0 && seen.look > 60 && seen.look < 14 * 20 - 40 && seen.max > 0.2 && seen.max <= TUNE.headMax + 1e-6, 'near you they look up now and then, never past the limit of the neck', seen);
  ok(seen.nod === 1, 'one nod a meeting', seen.nod);
  walkTo(4, Math.PI); fine(S, 3); ok(m.look === 0, 'not with their back to you');
  const t = byId(S, 'tam'); S.g.people = { v: { folk: { tam: { n: 9, f: 8 } } } };
  setHour(S, 7, 14); step(S); fine(S, 1); S.player.position.set(t.x + Math.sin(t.yaw) * 4, t.y, t.z + Math.cos(t.yaw) * 4); let waved = 0; fine(S, 5, () => { if (t.fa.want === 'wave') waved++; });
  ok(waved > 10, 'a friend who stands idle raises a hand', waved);
}

// ---- a big fish, and a boat at the berth
{
  S.player.position.set(L.centre.x + 200, 0, L.centre.z + 200); S.player.mode = 'walk';
  const idleAt = (h) => { setHour(S, 7, h); step(S); fine(S, 3); };
  idleAt(14.2);
  const who = still(S).sort((a, b) => still(S).filter((q) => Math.hypot(q.x - b.x, q.z - b.z) < 12).length - still(S).filter((q) => Math.hypot(q.x - a.x, q.z - a.z) < 12).length)[0];
  S.player.position.set(who.x + Math.sin(who.yaw) * 6, who.y, who.z + Math.cos(who.yaw) * 6);
  S.state.emit('catch', { id: 50, weight: 3, name: 'x' }, 'bag'); fine(S, 2); ok(!S.T.folk.some((f) => f.re.on), 'a small fish stirs nobody');
  S.state.emit('catch', { id: 51, weight: 55, name: 'x' }, 'bag');
  let most = 0, min = 9, acts = new Set(), t1 = -1, prot = 0;
  fine(S, 25, (t) => {
    const R = S.T.folk.filter((f) => f.re.on); most = Math.max(most, R.length); if (R.length) t1 = t;
    for (const f of R) { min = Math.min(min, Math.hypot(f.x - S.player.position.x, f.z - S.player.position.z)); if (!f.path.length) { acts.add(f.fa.want); for (const u of [L.boardAt, L.spots.chandlery, L.look.tel]) if (Math.hypot(f.x - u.x, f.z - u.z) < 2.15) prot++; } }
  });
  ok(most >= 1 && most <= 3 && t1 < 16 && min >= 1.6 && !prot, 'a big fish: one to three come and look, keep off 1.6 m, and go back to their day', { most, until: t1, nearest: +min.toFixed(2), acts: [...acts] });
  ok(['clap', 'point', 'cheer'].some((a) => acts.has(a)), 'they point, clap or cheer', [...acts]);
  fine(S, 20); S.state.emit('sold', [], 'home', 10); let sale = 0; fine(S, 3, () => { sale = Math.max(sale, S.T.folk.filter((f) => f.re.on).length); }); ok(sale >= 1 && sale <= 2, 'a sale draws one or two', sale); fine(S, 14); ok(!S.T.folk.some((f) => f.re.on), 'and it passes');
  S.g.bag = [{ id: 90, weight: 14 }]; fine(S, 12); let carry = 0; fine(S, 8, () => { carry = Math.max(carry, S.T.folk.filter((f) => f.re.on).length); }); S.g.bag = [];
  // the boat: from well off to the berth, slowing
  const M = L.quay.moor, bring = (tier) => {
    S.g.yard = { tier }; S.player.mode = 'helm'; let n = 0, cad = 0, bollard = 0, edge = 9; const bx = Math.max(L.quay.x0, Math.min(L.quay.x1, M.x)), bz = Math.max(L.quay.z0, Math.min(L.quay.z1, M.z));
    S.boat.position.set(M.x + L.ax * 130, 0, M.z + L.az * 130); fine(S, 1);
    const c = byId(S, 'cador'); let lg = 0;
    fine(S, 90, (t) => { const d = Math.max(0, 130 - t * 6 + Math.max(0, t - 17) * 4.5); S.boat.position.set(M.x + L.ax * d, 0, M.z + L.az * d); S.player.position.copy(S.boat.position);
      n = Math.max(n, S.T.folk.filter((f) => f.re.on && f !== c).length); if (c.re.on) cad = 1; if (VERB && c.re.on && ++lg % 40 === 1) console.log('  cador', t, (c.x - M.x).toFixed(1), (c.z - M.z).toFixed(1), 'goal', (c.goal.x - M.x).toFixed(1), (c.goal.z - M.z).toFixed(1), 'legs', c.path.length, c.fa.want, c.re.t.toFixed(1), 'boat', S.boat.position.x.toFixed(0), S.boat.position.z.toFixed(0)); if (c.re.on && !c.path.length && c.fa.want === 'haul') bollard = 1;
      for (const f of S.T.folk) if (!f.inside && !f.path.length && f.re.on) edge = Math.min(edge, Math.hypot(f.x - bx, f.z - bz)); });
    return { onlookers: n, cador: cad, bollard, edge: +edge.toFixed(2) };
  };
  idleAt(11.4); const small = bring(0); ok(small.onlookers >= 1 && small.onlookers <= 2 && small.cador && small.bollard && small.edge >= 1.05, 'your boat comes in: one or two watch, the ferry hand is at the bollard, the edge is clear', small);
  { const m = byId(S, 'morwenna'); fine(S, 70); ok(m.stand && m.stand.key === 'office' && !m.path.length && !m.re.on, 'and the harbour master, who came out to see her in, is back at her desk', { in: m.stand && m.stand.key, legs: m.path.length }); }
  idleAt(11.4); const big = bring(3); ok(big.onlookers >= 2 && big.onlookers <= 3, 'a big new boat draws two or three', big);
  S.player.mode = 'walk'; S.player.position.set(L.centre.x + 200, 0, L.centre.z + 200); S.boat.position.set(0, 0, 0);
  { // the last one in takes what they carried with them (a writing board was left standing in the air of the empty office)
    const o = L.B.office, held = () => S.T.folk.filter((f) => f.fa.drawn); idleAt(11); S.camera.position.set(o.x, o.y + 1.5, o.z); fine(S, 1); const day = held().length, wrong = held().filter((f) => f.inside).length;
    setHour(S, 7, 23.9); step(S); fine(S, 2); ok(day > 0 && !wrong && !held().some((f) => f.inside), 'nothing in their hands is left behind when they are in for the night', { day, night: held().filter((f) => f.inside).map((f) => f.d.id) }); S.camera.position.set(L.centre.x + 200, 30, L.centre.z + 200); }
  clean(watch(S, 200), 'after all that');
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
