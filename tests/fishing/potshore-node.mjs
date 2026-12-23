// E on the side deck with a pot aboard: ashore whenever a landing is in reach, the pot only when none is; and E always does what
// the prompt says. The real player, boat, crew and activities at the home jetty, in node:
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/fishing/potshore-node.mjs
// Then the other things on deck that ask for E: a pot in the water (own and a friend's), the lamp with the rod in hand, the
// ship's boat, the hold, a ladder and the seats.
const { playerRig } = await import('../move/node-rig.mjs');
const { createGameState } = await import('../../state.js'), A = await import('../../activities.js'), NF = await import('../../nightfish.js'), SB = await import('../../shipsboat.js'), Y = await import('../../shipyard.js');
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? '  ' + JSON.stringify(i).slice(0, 260) : ''}`); if (!c) fails++; };
const SHORE = 'E step ashore', POT = 'E set a pot over the side', JUMP = 'E jump overboard';
const R = await playerRig(), { boat, player, world: W } = R, state = createGameState(), said = [];
const say0 = player.say; player.say = (t, ...a) => { said.push(t); return say0.call(player, t, ...a); };
const act = A.createActivities({ state, world: W, boat, player }); act.keys = R.keys;
let hour = 11; state.hour = () => hour;
const lamp = NF.createNightFish({ scene: new R.THREE.Scene(), state, player, boat, ocean: R.ocean, world: W, weather: { state: { wind: { speed: 3 }, rain: 0 } }, beam: () => 2.4 });
const own = { tier: 0 }, yard = { record: own, shown: own, tender: null, useTender() {}, ownSpec: () => ({ tier: 0, up: {}, look: {} }) };
const ships = SB.createShipsBoat({ scene: new R.THREE.Scene(), state, boat, player, ocean: R.ocean, yard }); let lowered = 0;
const G = () => state.g.activities, down = () => G().pots.length;
/** stand on her deck at (lx, lz) in boat space and look at the prompt */
function stand(lx, lz, n = 20) { R.keysTo(); player.stopMoves(); R.crew.standAt(lx, lz); for (let i = 0; i < n; i++) R.step(); return player.prompt; }
function press(n = 150) { said.length = 0; R.press('KeyE'); for (let i = 0; i < n; i++) R.step(); return player.mode; }
const clear = () => { G().pots.length = 0; G().potsOwned = 2; };
// a berth beside the home jetty with water enough for a pot on her outer side, and open water
const D = W.dockDeck; let berth = null;
for (const s of [1, -1]) for (let z = Math.min(D.z0, D.z1) + 2; z < Math.max(D.z0, D.z1) && !berth; z += 2) {
  const x = s > 0 ? Math.max(D.x0, D.x1) + 3.2 : Math.min(D.x0, D.x1) - 3.2; if (!A.potSpot(W.groundAt, x + s * 3.2, z + 1.5).ok) continue;
  R.moor(x, z, 0); stand(1.05, 1.5, 2); if (player.near.shore) berth = { x, z, s };
}
console.log('berth', JSON.stringify(berth)); ok('a berth with a landing in reach and water for a pot', !!berth, berth);
const S = berth.s, atBerth = () => R.moor(berth.x, berth.z, 0), sea = { x: 200, z: -300 }; let far = null;
for (let i = 0; i < 400 && !far; i++) { const x = sea.x + (i % 20) * 9, z = sea.z - Math.floor(i / 20) * 9; if (A.potSpot(W.groundAt, x + S * 3.2, z + 1.5).ok) far = { x, z }; }
const atSea = () => R.moor(far.x, far.z, 0);

clear(); atBerth();
for (const [lx, lz] of [[1.05, 0.8], [1.05, 1.5], [0.95, 2.4], [-1.05, 1.5]]) {
  const p = stand(lx, lz); ok(`at the jetty with two pots, side deck (${lx}, ${lz}): the prompt is to step ashore`, p === SHORE, p);
  const m = press(); ok('and E steps ashore; no pot goes over', m === 'walk' && down() === 0, [m, down(), said]);
}
clear(); atSea(); { const p = stand(S * 1.05, 1.5); ok('no landing in reach: the prompt sets a pot', p === POT, [p, far]); const m = press(20); ok('and E sets it', m === 'crew' && down() === 1, [m, said]); }
{ const p = stand(1.05, -0.4); ok('away from the pot station at sea E goes over the side', p === JUMP, p); }

// a pot already in the water beside the berth
clear(); atBerth(); stand(S * 1.05, 1.5); { const r = act.setPot(berth.x + S * 4, berth.z + 1); ok('a pot lies beside the berth', r.ok, r.reason || ''); }
{ const p = stand(S * 1.05, 1.5); ok('it needs more time: E still steps ashore', p === SHORE && press() === 'walk' && down() === 1, [p, said]); }
G().pots[0].catch = [{ speciesId: 'spinylobster', name: 'Spiny lobster', length: 0.3, weight: 0.8 }];
{ const p = stand(S * 1.05, 1.5); ok('it is ready: E hauls it', p === 'E haul the pot', p); R.press('KeyE'); R.step(); act.update(1 / 60, R.t, player.position); ok('and the haul begins', !!act.hauling(), said);
  let was = 0; R.keysTo(['KeyE']); for (let i = 0; i < 1500 && down(); i++) { R.step(); act.update(1 / 60, R.t, player.position); was = i; } R.keysTo(); ok('held, it comes aboard', down() === 0, [was, said]); }
{ const p = stand(S * 1.05, 1.5); ok('then E steps ashore', p === SHORE && press() === 'walk', p); }
act.peerPot = () => ({ ready: false, prompt: 'E look at Ana\'s pot', use: () => said.push('looked') });
{ const p = stand(S * 1.05, 1.5); ok('a friend\'s pot that needs more time does not keep you aboard', p === SHORE && press() === 'walk', [p, said]); }
act.peerPot = () => ({ ready: true, prompt: 'E haul Ana\'s pot for them', use: () => said.push('hauled') });
{ const p = stand(S * 1.05, 1.5), m = press(20); ok('one that is ready is hauled', /haul Ana/.test(p) && m === 'crew' && said.includes('hauled'), [p, said]); }
act.peerPot = null;

// the lamp: the rod in hand after dark, at anchor
clear(); state.g.tackle = state.g.tackle || {}; NF.nightData(state.g).owned = ['oil']; hour = 23; lamp.debug.sync?.();
atSea(); boat.restoreRig({ anchor: 1 }); for (let i = 0; i < 600 && boat.anchorState !== 'set'; i++) R.step();
{ stand(S * 1.05, 1.5); player.tool = 'rod'; for (let i = 0; i < 20; i++) R.step(); const p = player.prompt; ok('at sea after dark, rod in hand: the lamp', p === 'E hang the lamp over the side', [p, boat.anchorState, lamp.lamp]); press(10); ok('and E hangs it', lamp.hung && down() === 0, said); lamp.takeIn?.(); lamp.debug.L.on = false; }
atBerth(); boat.restoreRig({ anchor: 1 }); for (let i = 0; i < 600 && boat.anchorState !== 'set'; i++) R.step();
{ stand(S * 1.05, 1.5); player.tool = 'rod'; for (let i = 0; i < 20; i++) R.step(); const p = player.prompt; ok('at the jetty after dark, rod in hand: ashore', p === SHORE && press() === 'walk' && !lamp.hung && down() === 0, [p, said]); }
hour = 11; player.tool = 'spear';

// the seats and the ladders keep their E, on every boat; the ship's boat gives way to a landing
for (const id of ['cutter', 'schooner', 'classic', 'smack', 'lugger', 'catamaran', 'ketch', 'brig', 'barque', 'junk']) {
  if (!Y.TIERS.some((T) => T.id === id)) continue;
  R.setTier(id); clear(); yard.record.tier = Y.TIERS.findIndex((T) => T.id === id);
  const bad = []; let n = 0, shore = 0, pots = 0; const boats = SB.shipsBoatOf(yard.record.tier);
  for (const where of ['berth', 'sea']) {
    if (where === 'berth') atBerth(); else atSea(); boat.restoreRig({ anchor: 1 }); for (let i = 0; i < 600 && boat.anchorState !== 'set'; i++) R.step();
    for (let lz = -4; lz <= 6; lz += 0.6) for (const lx of [-1.9, 0, 1.9]) {
      const p = stand(lx, lz, 1), L = R.crew.local; n++;
      if (player.near.shore && !/^E (take|trim|haul)/.test(p) && p !== SHORE) bad.push([where, +L.x.toFixed(1), +L.z.toFixed(1), p]);
      if (p === SHORE) shore++; if (p === POT) { pots++; if (player.near.ladderDown) bad.push([where, 'ladder', +L.x.toFixed(1), +L.z.toFixed(1), +player.near.ladderDown.d.toFixed(2)]); }
    }
  }
  ok(`${id}: with a landing in reach every place on deck but a seat steps ashore; the pot takes no ladder's E`, !bad.length && shore > 0, bad.length ? bad.slice(0, 6) : `${n} places, ashore ${shore}, pot ${pots}`);
  if (boats) { const lx = (boats.stand || 0) * (boats.side || 1); atSea(); boat.restoreRig({ anchor: 1 }); for (let i = 0; i < 600 && boat.anchorState !== 'set'; i++) R.step(); const p = stand(lx, boats.z); ok(`${id}: at sea E by the ship's boat lowers it`, p === 'E lower the ship\'s boat', [p, ships.canLower()]); lowered++; }
}
ok('a ship\'s boat was tried', lowered > 0, lowered);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
