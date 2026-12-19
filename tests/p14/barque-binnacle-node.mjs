// Node check: a walker cannot stand in the barque's binnacle, which is off the middle line (Phase 14 leftovers).
// Run from the repo root: node --import ./tests/zone/on-index.mjs tests/p14/barque-binnacle-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const { RIG } = await import('../../ship.js');
const { tierOf } = await import('../../shipyard.js');
const { setDeck, constrain, SLOOP_DECK } = await import('../../crew.js');
const { GEAR } = await import('../../barque.js');
let bad = 0; const ck = (ok, m) => { console.log(ok ? 'PASS' : 'FAIL', m); if (!ok) { bad++; process.exitCode = 1; } };
const D = RIG[tierOf('barque')].deck; setDeck(D);
const [bx, bz] = GEAR.binnacle, B = D.boxes.find((b) => b.cx !== undefined);
ck(!!B && B.cx === bx, 'the barque has an off-centre box at the binnacle');
const clear = (p) => !(Math.abs(p.x - B.cx) < B.hx - 1e-9 && p.z > B.z0 + 1e-9 && p.z < B.z1 - 1e-9);
for (const [dx, dz] of [[0, 0], [0.1, 0.05], [-0.2, 0.1], [0.3, -0.2], [0, 0.3], [-0.4, 0]]) {
  const p = constrain({ x: bx + dx, z: bz + dz }); ck(clear(p), `a walker at the binnacle ${dx},${dz} is moved out (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
}
const o = constrain({ x: bx + 1.0, z: bz }); ck(Math.abs(o.x - (bx + 1.0)) < 1e-9 && o.z === bz, 'clear deck beside it is untouched');
const m = constrain({ x: 0, z: bz }); ck(m.x === 0 && m.z === bz, 'the middle line is open (the box is not mirrored)');
const m2 = constrain({ x: -bx, z: bz }); ck(m2.x === -bx, 'the other side of the deck has no binnacle');
setDeck(null); ck(SLOOP_DECK.boxes.length === 1, 'the sloop deck is as before');
process.exit(bad ? 1 : 0);
