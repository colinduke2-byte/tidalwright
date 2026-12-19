// P2-06 (perf review 2): avoid.js keeps steering's sea-floor cells across frames (floorMemo). This checks, over a tour of
// animals swimming around a moving boat, that every answer is the very number a fresh lookup at the cell centre gives
// (Object.is), through ground mods, a region change, a swapped groundAt and the size cap; and reports the share answered from
// cells kept from earlier frames.
//   node --import ./tests/zone/on-index.mjs tests/avoid/floor-memo-node.mjs
const { W } = await import('../layout/world-node.mjs');
const { floorMemo } = await import('../../avoid.js');
const { groundModsChanged } = await import('../../terrain.js');
const { REGION } = await import('../../region.js');
let fails = 0;
const ok = (name, c, info = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!c) fails++; };
const G = { bump: 0, away: false, calls: 0 };
const home = (x, z) => { G.calls++; let h = W.groundAt(x, z); if (G.bump && x > 250 && x < 330 && z > -330 && z < -250) h += G.bump; return h; };
const world = { groundAt: (x, z) => (G.away ? -40 + Math.sin(x * 0.02) : home(x, z)) };
const ground = (x, z) => { const g = world.groundAt(x, z); return Number.isFinite(g) ? g : -40; };   // (as avoid.js's ground)
const fresh = (x, z) => ground((Math.floor(x * 2) + 0.5) / 2, (Math.floor(z * 2) + 0.5) / 2);
const M = floorMemo(world, ground, 20000), OLD = floorMemo(world, ground);   // OLD: cleared every frame, as before P2-06
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
// 40 animals in two pods, each swimming a slow circle around a centre that drifts with the boat
const fish = Array.from({ length: 40 }, (_, i) => ({ a: rnd() * 6.28, r: 4 + rnd() * 20, w: 0.2 + rnd() * 0.6, pod: i % 2 }));
let bad = 0, asked = 0, cx = 260, cz = -300;
const frame = (f) => {
  M.frame(); OLD.clear();
  cx += 0.05; cz -= 0.03;
  for (const F of fish) {
    F.a += F.w / 60;
    const px = cx + (F.pod ? 15 : -10) + Math.cos(F.a) * F.r, pz = cz + Math.sin(F.a) * F.r;
    for (const [dx, dz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) {   // steering reads the centre and a 3 m cross
      const g = M.q(px + dx, pz + dz); OLD.q(px + dx, pz + dz); asked++;
      if (!Object.is(g, fresh(px + dx, pz + dz))) { if (!bad) console.log(`  first wrong answer at frame ${f}: (${px + dx}, ${pz + dz}) ${g} vs ${fresh(px + dx, pz + dz)}`); bad++; }
    }
  }
};
let f = 0;
for (; f < 600; f++) frame(f);
const s1 = { ...M.stats }, o1 = { ...OLD.stats };
G.bump = 2.5; groundModsChanged(250, -330, 330, -250);   // a ground mod under the pods
for (; f < 900; f++) frame(f);
{ const prev = REGION.pkg; REGION.pkg = { id: 'test-away' }; G.away = true; for (; f < 1000; f++) frame(f); REGION.pkg = prev; G.away = false; }
for (; f < 1100; f++) frame(f);
{ const was = world.groundAt; world.groundAt = (x, z) => was(x, z) - 1; for (; f < 1200; f++) frame(f); world.groundAt = was; }   // a swapped groundAt (regiongate.js)
for (; f < 1300; f++) frame(f);
ok('every kept answer equals a fresh lookup (Object.is)', bad === 0, `${asked} lookups over ${f} frames, ${bad} wrong`);
ok('a ground mod, a region change and a swapped groundAt each cleared the memo', M.stats.clears >= 5, `${M.stats.clears} clears`);
const hit = s1.hits / (s1.hits + s1.misses);
ok('keeping the cells cuts the floor lookups by more than half', s1.misses * 2 < o1.misses, `first 600 frames: groundAt calls ${o1.misses} cleared every frame, ${s1.misses} kept (${(hit * 100).toFixed(1)}% of answers from the memo)`);
// the size cap: a long run across new sea keeps the memo bounded
for (let i = 0; i < 3000; i++) { M.frame(); for (let k = 0; k < 20; k++) M.q(1000 + i * 0.5 + k, 400 + k); }
ok('the memo stays under its cap', M.size <= 20000 + 20, `${M.size} cells`);
process.exit(fails ? 1 : 0);
