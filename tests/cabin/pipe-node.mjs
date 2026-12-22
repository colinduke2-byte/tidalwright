// Every cabin's stovepipe runs unbroken from its stove to its deck iron: no corner of it is behind the deckhead or the step in it.
//   node --import ./tests/zone/on-index.mjs tests/cabin/pipe-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
await import('../../ocean.js');
const { RIG } = await import('../../ship.js'), CAB = await import('../../cabins.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
for (let t = 0; t < RIG.length; t++) {
  const S = CAB.cabinSpec(t); if (!S) continue;
  const { plan: P } = CAB.buildInterior(t, { bunk: 1 }), Q = P.pipe;
  if (!Q) { console.log('      tier', t, 'no pipe below'); continue; }
  const legs = [[Q.a, Q.b], [Q.b, Q.c]]; let worst = 9;
  for (const [a, b] of legs) for (let i = 0; i <= 20; i++) { const u = i / 20, z = a.z + (b.z - a.z) * u, y = a.y + (b.y - a.y) * u; worst = Math.min(worst, Q.low(z) - y); }
  ok(worst > -0.02, `tier ${t}: clear of the deckhead and the step all along (${worst.toFixed(3)} m)`);
  ok(Q.b.y >= Q.a.y && Q.c.y >= Q.b.y - 0.02 && Q.d.y > Q.c.y, `tier ${t}: it never runs down (${[Q.a, Q.b, Q.c, Q.d].map((v) => v.y.toFixed(2)).join(' ')})`);
  ok(Math.abs(Q.c.x - Q.d.x) + Math.abs(Q.c.z - Q.d.z) < 1e-6, `tier ${t}: up through the deck plumb under its iron`);
}
process.exit(fails ? 1 : 0);
