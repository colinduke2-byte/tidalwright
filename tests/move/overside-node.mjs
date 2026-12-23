// Over the side from the middle of the deck: he walks to her rail, steps up on it and dives; he is never carried through the air to
// it (it took up to 14 s on the barque). node --import ./tests/zone/on-index.mjs tests/move/overside-node.mjs
import { playerRig } from './node-rig.mjs';
import { deckY } from '../../crew.js';
const R = await playerRig(), P = R.player, Y = await import('../../shipyard.js');
let bad = 0; const ok = (n, c, d = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n} ${d}`); };
for (const T0 of Y.TIERS) {
  const tier = Y.TIERS.indexOf(T0), up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = 1;
  if (!R.setTier(T0.id, up)) continue;
  R.moor(200, -300, 0.7);
  for (const [x, z] of [[1.4, 3.4], [-1, 0], [0.5, -1]]) {
    P.setMode('crew'); R.crew.standAt(x, z); for (let i = 0; i < 20; i++) R.step();
    R.press('Space'); R.step(); const T = P.debug.st.transit; if (!T) { ok(`${T0.id} from ${x}, ${z}: a jump starts`, false); continue; }
    let s = 0, air = 0, step = 0, inner = 0; const q = P.position.clone(), l = q.clone();
    for (let i = 0; i < 900 && P.debug.st.transit; i++) {
      R.step(); s += 1 / 60; const w = P.position.distanceTo(q); q.copy(P.position); step = Math.max(step, w);
      R.boat.group.worldToLocal(l.copy(P.position)); if (T.walk > 0) { inner++; air = Math.max(air, Math.abs(l.y - deckY(l.z, l.x))); }
    }
    for (let i = 0; i < 5; i++) R.step();
    ok(`${T0.id} from ${x}, ${z}: on her deck to the rail, then in`, P.mode !== 'crew' && P.mode !== 'walk' && s < 5 && air < 0.2 && step < 0.95, `${s.toFixed(1)} s, ${inner} frames on foot, ${air.toFixed(2)} m off the deck, longest frame ${step.toFixed(2)} m`);
  }
}
// leaving her deck by the ladder or the rail the hips stay where they were (they flew up by her height over the sea, 1.2 m on the smack)
let hip = null; P.model.traverse((o) => { if (!hip && /pelvis/i.test(o.name)) hip = o; }); ok('the hips are found', !!hip);
for (const [id, k] of [['smack', 'Space'], ['catamaran', 'KeyE'], ['schooner', 'KeyE'], ['brig', 'KeyE']]) {
  const plan = R.setTier(id, {}); R.moor(200, -300, 0.7); const H = plan.points[0]; P.setMode('crew'); R.crew.standAt(H.head[0] - H.out[0] * 0.4, H.head[2] - H.out[1] * 0.4); for (let i = 0; i < 30; i++) R.step();
  const y0 = hip.position.y; R.press(k); let most = 0; for (let i = 0; i < 12; i++) { R.step(); most = Math.max(most, hip.position.y - y0); }
  ok(`${id}: off her deck with ${k} the hips do not fly up`, !!P.debug.st.transit && most < 0.08, most.toFixed(3) + ' m');
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
