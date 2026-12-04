// Schools and rarity smoke test: node tests/school/smoke.mjs [--shots]
import { open, ROOT } from '../zone/harness.mjs';
const SHOTS = process.argv.includes('--shots');
const OUT = ROOT + 'p4shots/school/';
const h = await open('index-school.html', 'play=1&hour=10');
const shot = async (n) => { if (SHOTS) { await h.ev(() => { __tw.renderer.render(__tw.scene, __tw.camera); }); await h.page.screenshot({ path: OUT + n + '.png' }); } };
const r = await h.ev(() => {
  const T = __tw; T.freeze = true; T.advance(1);
  return { st: T.rarity.status(), sch: T.schools.status(), env: T.life.env, legends: T.life.populations.filter((p) => p.sp.legend).map((p) => p.sp.id) };
});
console.log('legend species', r.legends, 'env', r.env);
console.log('schools at start', JSON.stringify(r.sch.stats));
// a bait ball in open water, a diver beside it
const X = 3000, Z = 1200;
const b = await h.ev(([X, Z]) => {
  const T = __tw; T.schools.force({ x: X, z: Z, age: 60 });
  __twTeleport(X - 14, Z, 'dive', -7, Math.PI / 2, 0.05); T.advance(3);
  __twTeleport(X - 14, Z, 'dive', -7, Math.PI / 2, 0.05); T.advance(0.2);
  return T.schools.status();
}, [X, Z]);
console.log('ball', JSON.stringify(b.live.find((q) => q.id === 'bb-test')), JSON.stringify(b.stats));
await shot('ball-under');
// diver swims into the ball: fish part around them
const part = await h.ev(([X, Z]) => {
  const T = __tw, P = T.player.position, pool = T.schools.pools.bait;
  P.set(X, -6, Z); T.advance(0.1);
  const B = T.schools.live.find((q) => q.id === 'bb-test'); P.set(B.x, B.y, B.z); T.player.velocity.set(0, 0, 0);
  T.advance(1 / 30);
  let minD = 1e9; const A = pool.near.instanceMatrix.array;
  for (let i = 0; i < pool.near.count; i++) { const d = Math.hypot(A[i * 16 + 12] - P.x, A[i * 16 + 13] - P.y, A[i * 16 + 14] - P.z); minD = Math.min(minD, d); }
  return { minD, near: pool.near.count, far: pool.far.count };
}, [X, Z]);
console.log('diver inside the ball: nearest fish', part.minD.toFixed(2), 'm', part);
await shot('ball-parting');
// from the boat: boil and spray
const boat = await h.ev(([X, Z]) => {
  const T = __tw; T.boat.position.set(X - 40, 0, Z - 20); T.boat.heading = Math.atan2(40, 20); T.player.setMode('helm'); T.cam.reset(T.boat.heading, 0.25); T.cam.settle();
  let boil = 0, spray = 0; for (let k = 0; k < 100; k++) { T.advance(0.5); const s = T.schools.status(); boil = Math.max(boil, s.live.find((q) => q.id === 'bb-test')?.boil ?? 0); spray = Math.max(spray, T.schools.stats.draws); }
  const bb = T.schools.live.find((q) => q.id === 'bb-test');
  return { boil, near: T.schools.baitBallNear(X - 40, Z - 20, 260)?.id, boost: T.schools.biteBoost(bb.x, bb.z), boostFar: T.schools.biteBoost(X + 500, Z), birds: T.schools.baitBalls(X, Z, 500).length };
}, [X, Z]);
console.log('from the boat', boat);
await shot('ball-boat');
// night reef
const night = await h.ev(() => {
  const T = __tw; T.schools.force(null); T.state.g.time = 23 / 24 * 1200; T.advance(3);
  __twTeleport(T.world.reef.x, T.world.reef.z, 'dive', -4, 0.8, 0.1); T.advance(4);
  return { env: T.life.env, st: T.rarity.status().ctx };
});
console.log('night', night.env);
await shot('night-reef');
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
