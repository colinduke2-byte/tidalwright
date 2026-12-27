// The boom of the camera on foot asks for the solid boxes along it once (camera.js gatherBoxes): the same points are blocked as when each was asked for.
//   node --import ./tests/zone/on-index.mjs tests/perf2/boom-node.mjs
import { openPage } from '../hitch/page.mjs';
const page = await openPage({ query: 'play=1&hour=11' }), { tw } = page, W = tw.world, MS = 1000 / 60;
const { HARBOURS: H } = await import('../../oneworld.js'); let bad = 0;
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${x}`); if (!c) bad++; };
const run = async (n) => { for (let i = 0; i < n; i++) { page.frame(MS); if ((i & 7) === 7) await page.settle(); } };
let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const inside = (bs, x, z) => { let n = 0; for (const b of bs) { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; if (Math.abs(dx * c - dz * s) < b.hw + 0.15 && Math.abs(dx * s + dz * c) < b.hd + 0.15) n++; } return n; };
async function place(name, x, z, R) {
  let pts = 0, hit = 0, diff = 0;
  for (let k = 0; k < 1500; k++) {
    const a = rnd() * 7, l = 1 + rnd() * 9, px = x + (rnd() - 0.5) * R, pz = z + (rnd() - 0.5) * R, cx = px + Math.sin(a) * l, cz = pz + Math.cos(a) * l, all = [...W.boxesNear((px + cx) / 2, (pz + cz) / 2, l / 2 + 0.4)];
    for (let i = 0; i <= 12; i++) { const qx = px + (cx - px) * i / 12, qz = pz + (cz - pz) * i / 12, one = inside(W.boxesNear(qx, qz, 0.4), qx, qz), two = inside(all, qx, qz); pts++; hit += one > 0; diff += (one > 0) !== (two > 0); }
  }
  ok(`${name}: every point of 1,500 booms answers the same`, diff === 0 && hit > 50, `${pts} points, ${hit} in a box, ${diff} different`);
}
await run(60); await place('the Key', 0, 0, 90);
tw.boat.position.set(H.gullhaven.x - 200, 0, H.gullhaven.z); tw.player.setMode('helm'); await run(700);
const s = (tw.town.layout || tw.town.computeLayout()).spots; globalThis.__twTeleport(s.quayRoot.x, s.quayRoot.z, 'walk', null, 0, 0.1); await run(400); await place('Gullhaven', s.quayRoot.x, s.quayRoot.z, 110);
{ let least = 99; for (let r = 0; r < 3; r++) { let n = 0; const o = W.boxesNear; W.boxesNear = (...a) => { n++; return o(...a); }; await run(60); W.boxesNear = o; least = Math.min(least, n / 60); }   // (the steady rate: the beach's crabs are set up once, some time in the first seconds, with a hundred or so of their own)
  ok('standing on the quay, the boxes are asked for less than five times a frame', least < 5, least.toFixed(2)); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
