// Between a ship and her boat alongside (shipsboat.js lower and hoist, player.js changeBoat): the body goes over the rail, it is
// not cut from one to the other. The real player, crew and ship's boat on the game's ground.
//   node --import ./tests/zone/on-index.mjs tests/move/changeboat-node.mjs
const { playerRig } = await import('./node-rig.mjs'); const R = await playerRig(), P = R.player, { THREE, boat } = R; let bad = 0; const ok = (m, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (i !== '' ? '  ' + i : '')); if (!c) bad++; };
const { createShipsBoat, shipsBoatOf } = await import('../../shipsboat.js'), Y = await import('../../shipyard.js'), { RIG } = await import('../../ship.js'), C = await import('../../crew.js');
for (const id of ['brig', 'ketch']) {
  R.setTier(id); R.moor(200, -300, 0.7); const T = Y.tierOf(id), own = { tier: T, up: {}, look: {} };
  const yard = { record: own, shown: own, tender: null, useTender(r) { this.tender = r; this.shown = r || own; R.setTier(r ? 'dinghy' : id); }, ownSpec: () => own }, state = { g: {}, emit() {}, on() {} };
  R.hold = null; boat.restoreRig({ anchor: 1 }); boat.position.set(200, 0, -300); boat.speed = 0;
  const inn = P.onInteract, onn = P.onNear, sb = createShipsBoat({ scene: R.scene, state, boat, player: P, ocean: R.ocean, yard, net: null }), q = shipsBoatOf(T), step = () => { sb.update(R.H, R.t); R.step(); };
  P.setMode('crew'); R.crew.standAt((q.side || 1) * 1.6, q.z); for (let i = 0; i < 30; i++) step();
  const world = () => P.position.clone(); let last = world(), worst = 0, high = -9; const deck = P.position.y; const L = sb.lower(R.t); ok(`${id}: lowered`, L.ok, L.text);
  const go = (n) => { let k = 0; for (; k < n; k++) { step(); if (!P.debug.st.transit) break; const p = world(); worst = Math.max(worst, p.distanceTo(last)); high = Math.max(high, p.y); last = p; } return k; };
  let k = go(200); ok(`${id}: over the rail and down into her boat, in about a second, nowhere cut`, P.mode === 'helm' && k > 50 && k < 90 && worst < 0.25 && high > deck + 0.9, `${k} frames, ${worst.toFixed(3)} m at most, ${(high - deck).toFixed(2)} m up`);
  for (let i = 0; i < 60; i++) step(); last = world(); worst = 0; const from = P.position.y; const H = sb.hoist(R.t); ok(`${id}: hoisted`, H.ok, H.text); last = world();
  k = go(300); const l = boat.group.worldToLocal(P.position.clone());
  ok(`${id}: up over her rail on to her deck by the boat`, P.mode === 'crew' && worst < 0.25 && Math.abs(l.y - C.deckY(l.z, l.x)) < 0.15 && Math.abs(l.z - q.z) < 3.5, `${k} frames, ${worst.toFixed(3)} m at most, deck ${C.deckY(l.z, l.x).toFixed(2)}, at ${l.toArray().map((v) => v.toFixed(2)).join()}`);
  P.onInteract = inn; P.onNear = onn; for (let i = 0; i < 60; i++) R.step();
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
