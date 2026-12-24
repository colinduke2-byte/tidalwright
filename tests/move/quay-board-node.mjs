// Aboard on foot from a quay alongside (ladders.js quayStep, player.js), every boat, the real player.js:
//   node --import ./tests/zone/on-index.mjs tests/move/quay-board-node.mjs
// He steps over her rail where he stands, or a short way along the quay, and is at the helm or on her deck within seconds, wherever along
// her side he pressed E. He used to be led to the ladder on her stern at the pace of a climb: up to 15 s, and through her side.
import assert from 'node:assert/strict';
import { playerRig } from './node-rig.mjs';
const { RIG } = await import('../../ship.js'), Y = await import('../../shipyard.js'), R = await playerRig(), P = R.player, B = R.boat; R.moor(200, -300);
const BIG = new Set(['brig', 'barque']);   // (a high side: up her ladder where one hangs near him)
for (const [i, T] of Y.TIERS.entries()) {
  const plan = R.setTier(T.id), PR = plan.prof, L = PR.zFwd - PR.zAft; let worst = 0, n = 0; B.hullBow = i ? RIG[i].bow - 0.2 : undefined;
  for (const f of [0.15, 0.3, 0.5, 0.65, 0.8]) for (const s of [1, -1]) {
    const z = PR.zAft + f * L, x = s * (PR.at(PR.side, z, 0.4) + 0.8);
    B.position.set(200, 0, -300); B.group.position.set(200, 0, -300); B.group.rotation.set(0, 0, 0); B.group.updateMatrixWorld(true);
    P.setMode('walk', { x: 200 + x, z: -300 + z, y: 1.2 }); P.position.set(200 + x, 1.2, -300 + z); P.debug.st.transit = null;
    P.update(1 / 60, R.t, { keys: new Set(), pressed: new Set(['KeyE']), camYaw: 0 }); const X = P.debug.st.transit; P.debug.st.transit = null;
    if (!X) { assert.ok(BIG.has(T.id), `${T.id}: no way aboard at ${f} of her length`); continue; }
    n++; worst = Math.max(worst, X.dur); assert.ok(X.dur < (T.id === 'barque' ? 11 : T.id === 'brig' ? 8 : 6.5), `${T.id}: ${X.dur.toFixed(1)} s from ${f} of her length`);
    if (X.kind === 'hop') for (const q of X.path.slice(0, -1)) assert.ok(q.u > 0.99 || q.x * s > -0.3 || !X.P.quay, `${T.id}: never through her to the other side`);
  }
  assert.ok(n > 0, T.id + ': boarded from somewhere'); console.log(`ok  ${T.id.padEnd(10)} ${n} places, ${worst.toFixed(1)} s at most`);
}
process.exit(0);
