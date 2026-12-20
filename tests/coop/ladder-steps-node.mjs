// Co-op: a friend's copy climbs a boarding ladder rung by rung (Phase 14 follow-up, wip/p14-deckfollow). In node, with the
// real player.js climbing a ladder (tests/move/node-rig.mjs) and the real remote-players.js drawing it from the presence it sends.
//   node --import ./tests/zone/on-index.mjs tests/coop/ladder-steps-node.mjs
// Before: remote-players.js was sent only how far through the climb (tu), and its copy stepped three times on any ladder.
// Now the presence carries the rung phase (a.rp) and the copy steps as often as the climber does.
const { playerRig } = await import('../move/node-rig.mjs');
const RP = await import('../../remote-players.js');
let fails = 0;
const ok = (n, c, d = '') => { if (!c) fails++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${d !== '' ? '  ' + (typeof d === 'string' ? d : JSON.stringify(d)) : ''}`); };
const R = await playerRig(), P = R.player, { THREE } = R;
{ // (the name tags are DOM: the stand-in document's elements get what remote-players.js calls on them)
  const mk = document.createElement, cl = { add() {}, remove() {}, toggle() {}, contains: () => false };
  document.createElement = (tag) => { const e = mk(tag); for (const k of ['append', 'appendChild', 'remove', 'setAttribute', 'addEventListener']) if (typeof e[k] !== 'function') e[k] = () => {}; e.style ??= {}; e.classList ??= cl; return e; };
  if (document.body && typeof document.body.appendChild !== 'function') document.body.appendChild = () => {}; }
// steps: a leg changes at each whole rung of the phase (character.js ladderPose, sin(phase * pi)), counted once each way
const steps = (a) => { const v = a.filter((x) => x != null); return v.length ? Math.floor(Math.max(...v)) - Math.floor(Math.min(...v)) : 0; };
for (const id of ['barque', 'smack']) {
  const plan = R.setTier(id); R.moor(200, -300, 0.7); const B = R.boat, Pt = plan.points[0];
  const v = new THREE.Vector3(Pt.approach[0] + Pt.out[0] * 3, 0, Pt.approach[2] + Pt.out[1] * 3).applyQuaternion(B.group.quaternion).add(B.group.position);
  R.place('swim', v.x, v.z, Math.atan2(B.position.x - v.x, B.position.z - v.z)); for (let i = 0; i < 12; i++) R.step();
  // the friend's view of me: a stand-in net whose one peer is this player's presence
  let pres = null, sent = 1e7;
  const net = { mode: 'host', on() {}, peers: () => (pres ? [{ peer: 'p2', name: 'Friend', sent, p: { pl: pres } }] : []) };
  const RPS = RP.createRemotePlayers({ scene: R.scene, net, ocean: R.ocean, world: R.world, boat: R.boat, camera: R.camera });
  R.press('KeyE');
  const local = [], remote = [], rps = [];
  for (let i = 0; i < 60 * 16; i++) {
    R.step(); sent += 1000 / 60;
    pres = RP.localAvatarState(P, null, null, pres);
    RPS.update(1 / 60);
    const as = P.animState, e = RPS.entries[0];
    if (as.transit === 'ladder' && as.u > 0.2 && as.u < 0.8) { local.push(as.rungPh); if (pres.a.rp !== undefined) rps.push(pres.a.rp); }
    if (e && e.T && e.S.transit === e.T && e.T.kind === 'ladder' && e.T.u > 0.2 && e.T.u < 0.8) remote.push(e.T.rungPh);
    if (!as.transit && i > 120 && !(e && e.S.transit)) break;   // (the copy runs a little behind)
  }
  const nl = steps(local), nr = steps(remote), rungs = Pt.ladder && Pt.ladder.rungs ? Pt.ladder.rungs.length : 0;
  ok(`${id}: the presence carries the rung phase on her ladder`, rps.length > 10 && rps.length === local.length, `${rps.length} of ${local.length} frames`);
  ok(`${id}: the friend's copy steps as often as the climber (${rungs} rungs)`, nl >= 2 && Math.abs(nr - nl) <= 1 && remote.every((v) => v != null), `climber ${nl} steps, copy ${nr}; frames ${local.length}/${remote.length}, copy without a phase ${remote.filter((v) => v == null).length}; phase ${local.find((v) => v != null)?.toFixed(2)}..${local.at(-1)?.toFixed(2)} / ${remote.find((v) => v != null)?.toFixed(2)}..${remote.at(-1)?.toFixed(2)}`);
  if (id === 'barque') ok('barque: her ladder takes more than the old three steps', nl > 6, nl);
  RPS.dispose?.();
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
