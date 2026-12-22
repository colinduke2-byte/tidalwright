// A friend aboard as you see them (crew.js showAt), on every boat's real deck, in node:
//   node --import ./tests/zone/on-index.mjs tests/coop/aboard-node.mjs
// 1. every place a body can stand on the deck (and the boarding platform) is drawn where it was sent: nothing is pulled in to a
//    small boat's box; a damaged place is held near the boat;
// 2. lying, cold and below reach the drawn body; someone below is seen only by someone below;
// 3. what is published (remote-players.js localAvatarState): nothing extra while standing warm on deck.
const { playerRig } = await import('../move/node-rig.mjs');
const { createCrew, constrain, deckBox } = await import('../../crew.js'), CR = await import('../../crew.js');
const { RIG, refitBoatModel } = await import('../../ship.js'), Y = await import('../../shipyard.js'), PB = await import('../../partboxes.js'), RP = await import('../../remote-players.js');
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? '  ' + JSON.stringify(i).slice(0, 300) : ''}`); if (!c) fails++; };
const R = await playerRig(), { boat, player } = R; R.moor(200, -300);
const f = { peer: 'b', isMe: false, role: 'guest', name: 'Ben', pal: 'coral', inSession: true, away: false, p: {} };
const own = {}, net = { mode: 'host', selfPeer: 'a', peers: () => [f], hostPresence: () => own, setPresence(p) { for (const k in p) { if (p[k] == null) delete own[k]; else own[k] = p[k]; } }, request: () => 1, onRequest() {}, on() {} };
const crew = createCrew({ net, boat, player, w: {} });
const K = { keys: new Set(), pressed: new Set() }; let t = 1;
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 30; crew.update(1 / 30, t, K); } };
const body = () => crew.debug.rigs.get('b');
const show = (cr, a = {}, n = 60) => { f.p = { cr: JSON.parse(JSON.stringify(cr)), pl: { m: 'crew', a } }; step(n); return body(); };

for (let T = 0; T < RIG.length; T++) {
  const D0 = RIG[T].deck; if (T) refitBoatModel(boat.debug.model, R.ocean.look, Y.specOf(Y.cleanYard({ tier: T, owned: [T], up: {} }), 0));
  const D = T && D0 ? PB.fitDeck(D0, boat.debug.model.root).deck : null; boat.deck = D; CR.setDeck(D); if (D && D.swim) D.swimOn = true;
  const B = deckBox(); let worst = 0, n = 0, at = null, wide = 0, zz = [9, -9];
  for (let z = -16; z <= 40; z += 0.8) for (let x = -7; x <= 7; x += 0.7) {
    const p = constrain({ x, z }), e = Math.max(Math.abs(p.x) - B.x, B.z0 - p.z, p.z - B.z1); n++; wide = Math.max(wide, Math.abs(p.x)); zz = [Math.min(zz[0], p.z), Math.max(zz[1], p.z)];
    if (e > worst) { worst = e; at = { ...p }; }
  }
  ok(`${Y.TIERS[T].id}: every place on deck can be shown (half width ${wide.toFixed(1)}, ${zz.map((v) => v.toFixed(1)).join(' to ')} m)`, worst <= 0.001, worst ? { worst, at } : '');
  const p = constrain({ x: 7, z: zz[1] * 0.3 }), e = show({ s: 'deck', x: p.x, z: p.z, f: 1 }, {}, 40), r = e && e.rig.root;
  ok(`${Y.TIERS[T].id}: a friend at her side stands there`, r && r.visible && Math.hypot(e.x - p.x, e.z - p.z) < 0.05, r ? [e.x, p.x] : 'no body');
}
{ const e = show({ s: 'deck', x: 1e6, z: -1e6, f: 0 }), B = deckBox(); ok('a damaged place is held near the boat', Math.abs(e.x) <= B.x && e.z >= B.z0); }
{ let e = show({ s: 'deck', x: 0, z: 0, f: 0 }, { li: [0.4, 0.1] }); ok('a friend lying down lies down', e.drv.S.lie === 0.4 && e.drv.S.lieProp === 0.1);
  e = show({ s: 'deck', x: 0, z: 0, f: 0 }, { ch: 0.7 }); ok('a cold friend is cold, and up again', e.drv.S.chill === 0.7 && e.drv.S.lie === null);
  e = show({ s: 'deck', x: 0, z: 0, f: 0, b: [0.2, -0.5, 1, 0] }); ok('a friend below is not seen from the deck', !e.rig.root.visible);
  player.indoors = true; e = show({ s: 'deck', x: 0, z: 0, f: 0, b: [0.2, -0.5, 1, 0] }); const q = e.rig.root.position;
  ok('and is, at their own place, by someone below', e.rig.root.visible && Math.hypot(q.x - 0.2, q.y + 0.5, q.z - 1) < 0.02, [q.x, q.y, q.z]); player.indoors = false;
  e = show({ s: 'deck', x: 0, z: 0, f: 0 }); ok('back on deck: seen again', e.rig.root.visible); }
for (const [n, cr, a] of [['junk place', { s: 'deck', x: 'a', z: null, f: {}, b: ['x', null, {}] }, { li: ['x'], ch: 'cold' }], ['junk station', { s: 'deck', st: '__proto__', x: [], b: 7 }, { li: 3, ch: {} }], ['no pl', { s: 'look' }, null]])
  { let threw = ''; try { const e = show(cr, a, 5); const q = e && e.rig.root.position; if (q && !(Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z))) threw = 'NaN place'; } catch (e) { threw = e.stack; } ok(`${n}: nothing throws`, !threw, threw); }
{ player.setMode('walk', { x: 200, z: -330 }); const a = RP.localAvatarState(player, null).a; ok('standing warm: no cold or lying fields are sent', !('ch' in a) && !('li' in a));
  player.chill = { meter: 0.5 }; player.lie = { h: 0.42, prop: 0.1 }; const b = RP.localAvatarState(player, null).a; ok('the real player cold and lying: both are sent', b.ch === 0.5 && JSON.stringify(b.li) === '[0.42,0.1]', b); player.chill = player.lie = null; }
{ f.p = {}; R.hold = null; const b0 = { x: boat.position.x, z: boat.position.z, h: boat.heading }; boat.puppet = { ...b0, spd: 1, sheet: 0.5, hoist: 0, yawRate: 0, anchor: 0 };   // as tow.js holds her
  for (let i = 0; i < 60; i++) { if (boat.puppet) boat.puppet.x += 1 / 30; step(); }
  const s = own.w && own.w.boat; ok('the host under tow: the friends are told where she goes', !!boat.puppet && s && Math.abs(s.x - (b0.x + 2)) < 0.1, s && [s.x, b0.x]); boat.puppet = null; }
{ boat.puppet = null; player.setMode('helm'); crew.debug.my.seat = crew.debug.my.want = 'helm'; crew.debug.claim('a', 'helm'); step(3); const s0 = own.cr && own.cr.s; crew.standAt(0, 0); step(3);
  ok('put on deck from the helm: the helm is free and the friends see you on deck', s0 === 'helm' && own.cr.s.startsWith('deck') && crew.debug.claim('b', 'helm') === 'helm', [s0, own.cr]); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
