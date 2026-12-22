// The reef stones of Ringwater and the cairns of Longfjord as made again on 22 Dec 2026 (node only):
//   node --import ./tests/zone/on-index.mjs tests/region/story-stones-node.mjs
// 1. Each stands where story.js puts it, all of it inside a few metres of the place and no higher than its `top` (the cairns' sight stone a
//    little over), every number finite, its foot down on the ground; built twice it is the same (co-op).
// 2. Nobody walks through them: world.obstaclesNear answers their solids while the system stands (also through an accessor that ignores
//    writes, as regiongate.js has it away from home) and exactly the old answer after dispose. A wader gets between the ring's posts, and a reader
//    held off by the solids is still in reach.
// 3. The last cairn's face stone looks down its headland to the open sea, the others over the fjord.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${c ? '' : ' ' + w}`); };
const PR = 0.35;   // player.js: a walker's radius

for (const [reg, file, make, solidsOf, spread, over] of [['coral', 'stones', 'createStones', 'stoneSolids', 3.4, 0.02], ['north', 'cairns', 'createCairns', 'cairnSolids', 3.2, 0.25]]) {
  const P = (await import(`../../regions/${reg}/region.js`)).default, M = await import(`../../regions/${reg}/${file}.js`), shapes = [];
  for (const I of P.atlas.islands) shapes.push((await P.kinds[I.kind]()).shape(I));
  const G = (x, z) => { let h = null; for (const s of shapes) { const v = s.height(x, z); if (v != null && (h == null || v > h)) h = v; } return h ?? P.seabed(x, z); };
  const base = [{ x: 0, z: 0, r: 1 }], far = () => base.slice();
  const world = { groundAt: G }; Object.defineProperty(world, 'obstaclesNear', { configurable: true, enumerable: true, get: () => far, set() {} });
  const build = (w = world) => { const sc = new THREE.Scene(), sys = M[make]({ pkg: P, world: w, scene: sc }); return { sys, p: sys.mesh.geometry.attributes.position.array }; };
  const A = build(), S = A.sys.sites, p = A.p;
  const q = S.map(() => ({ r: 0, hi: -1e9, lo: 1e9, n: 0 })); let bad = 0, lost = 0;
  for (let i = 0; i < p.length; i += 3) {
    if (!Number.isFinite(p[i] + p[i + 1] + p[i + 2])) { bad++; continue; }
    let k = -1, d = 40; S.forEach((s, j) => { const e = Math.hypot(p[i] - s.x, p[i + 2] - s.z); if (e < d) { d = e; k = j; } });
    if (k < 0) { lost++; continue; } q[k].r = Math.max(q[k].r, d); q[k].hi = Math.max(q[k].hi, p[i + 1] - S[k].top); q[k].lo = Math.min(q[k].lo, p[i + 1] - S[k].ground); q[k].n++;
  }
  ok(`${reg}: every one inside ${spread} m of its place (${q.map((e) => e.r.toFixed(1)).join(' ')}), its top at its top (${q.map((e) => e.hi.toFixed(2)).join(' ')}), its foot in the ground`, !bad && q.every((e) => e.n && e.r < spread && e.hi < over + 0.001 && e.hi > -0.2 && e.lo < 0), `${bad} bad, ${JSON.stringify(q)}`);
  ok(`${reg}: nothing drawn far from them but the disc's flagstones`, lost === 0 || (reg === 'north' && lost <= 8 * 36), String(lost));
  const solids = M[solidsOf](S), s0 = S[0];
  const near = () => world.obstaclesNear(s0.x + 1, s0.z, 1.5);
  ok(`${reg}: while they stand the world answers their solids beside its own`, near().some((o) => Math.hypot(o.x - s0.x, o.z - s0.z) < 0.01) && near()[0] === base[0] && !world.obstaclesNear(s0.x + 60, s0.z, 1.5).some((o) => o !== base[0]));
  A.sys.dispose(); ok(`${reg}: after dispose the world answers as before`, world.obstaclesNear === far);
  const plain = { groundAt: G, obstaclesNear: far }, C = build(plain); ok(`${reg}: also in a plain world object`, plain.obstaclesNear(s0.x, s0.z, 1).length === 2 && (C.sys.dispose(), plain.obstaclesNear === far));
  const B = build(); ok(`${reg}: built twice, the same`, B.p.length === p.length && B.p.every((v, i) => v === p[i])); B.sys.dispose();
  ok(`${reg}: a reader held off by the solids is in reach (${M.REACH} m)`, solids.every((o) => S.some((s) => Math.hypot(o.x - s.x, o.z - s.z) + (o.r < 0.5 ? 0 : o.r + PR) < M.REACH - 0.2)));
  if (reg === 'coral') {
    let gap = 9; for (const a of solids) for (const b of solids) if (a !== b && a.r < 0.5 && b.r < 0.5) gap = Math.min(gap, Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r - 2 * PR);
    const open = S.every((s) => { for (let d = 1.95; d < 5; d += 0.1) if (solids.some((o) => Math.hypot(o.x - s.x + Math.sin(s.face) * d, o.z - s.z + Math.cos(s.face) * d) < o.r + PR - 0.06)) return false; return true; });
    ok(`coral: a wader gets between the posts (${gap.toFixed(2)} m to spare at the narrowest), and the ring is open on the side you sight from`, gap > 0.1 && open);
  } else {
    const down = (s) => G(s.x, s.z) - G(s.x + Math.sin(s.sea) * 2.5, s.z + Math.cos(s.sea) * 2.5);
    ok(`north: each face stone looks out over falling ground (${S.map((s) => down(s).toFixed(1)).join(' ')} m down in 2.5 m)`, S.every((s) => down(s) > 0.5));
  }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
