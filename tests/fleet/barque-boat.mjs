// The four-masted barque's ship's boat (shipsboat.js, ship.js buildShipsBoat; barque.js rig.shipsBoat), headless in node:
//   node --import ./tests/zone/on-index.mjs tests/fleet/barque-boat.mjs
// The barque carries the dinghy in radial davits on her port quarter (barque.js DAVITS: swung out, griped to a spar at her
// rail, clear of her side, under her spanker boom, aft of the gangway), and it goes down and up on its falls; until the
// davits it sat on chocks over the hatch amidships, which those checks guarded. The brigantine carries one too (tests/fleet/brig-boat.mjs), and the expedition ketch her tender (tests/fleet/ketch-tender.mjs).
// The same flow as the brigantine's: at anchor it is lowered alongside (the player's boat becomes the
// dinghy through the shipyard's tender, oars out), the ship stays at her anchor as a model of her own with the boat on deck
// hidden; the boat cannot be rowed into her side; it is hoisted only alongside and slow, and then the boat is the ship again
// where she lay, at anchor. A saved game with the boat out comes back with it out (the ship where she lay, the boat where it
// was), and a new game puts it back aboard.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, HULL } = await import('../../ocean.js');
const SHIP = await import('../../ship.js');
const { RIG, refitBoatModel } = SHIP;
const { tierOf, applyTune } = await import('../../shipyard.js');
const { createShipsBoat, shipsBoatOf, SHIPS_BOAT } = await import('../../shipsboat.js');
const { createRowing } = await import('../../rowing.js');
const B = tierOf('barque'), BR = tierOf('brig'), KE = tierOf('ketch'), DINGHY = tierOf('dinghy'), G = RIG[B];
let fails = 0;
const check = (ok, text, extra) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${!ok && extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`); if (!ok) fails++; };

// ── the boat on her deck ──
for (let t = 0; t < RIG.length; t++) if (t !== B && t !== BR && t !== KE) check(!shipsBoatOf(t), `${t}: carries no ship's boat`);
const q = shipsBoatOf(B);
check(q && q.tier === DINGHY, `the barque carries the dinghy (tier ${q && q.tier})`);
const scene0 = new THREE.Scene(), ocean0 = createOcean(scene0), boat0 = createBoat(scene0, ocean0), model0 = boat0.debug.model;
refitBoatModel(model0, ocean0.look, { tier: B, up: {}, look: {} });
const sb = model0.root.getObjectByName('ship-boat');
check(!!sb && model0.shipsBoat === sb, 'ship.js draws the ship\'s boat as a mesh of its own (ship-boat)');
if (sb) {
  const bb = new THREE.Box3().setFromObject(sb), deck = (z) => { const Z = G.deck.Z, Y = G.deck.Y; let i = 1; while (i < Z.length - 1 && Z[i] < z) i++; return Y[i - 1] + (Y[i] - Y[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); };
  const hatch = G.houses[2], jigger = G.masts[0], h = sb.userData.hang, falls = model0.shipsBoatFalls;
  check(bb.min.x > 0 && bb.min.z > G.lines.stern && bb.max.z < jigger.z - 1, `it hangs on her port quarter, abaft the jigger mast (z ${bb.min.z.toFixed(2)} to ${bb.max.z.toFixed(2)}, x from ${bb.min.x.toFixed(2)})`);
  check(bb.max.z < 22 && bb.max.z < hatch.z0, 'clear of her gangway (z 22 to 27) and of the hatch amidships');
  // her side, rail and everything else of the ship's own (the davits and their spar left out) beside the boat
  let side = 0; { const v = new THREE.Vector3();
    for (const name of ['ship-hull', 'ship-detail']) { const m = model0.root.getObjectByName(name), P = m.geometry.attributes.position, parts = m.userData.parts || [];
      for (let i = 0; i < parts.length; i++) { if (/davits/.test(parts[i][0])) continue; const b = i + 1 < parts.length ? parts[i + 1][1] : P.count;
        for (let k = parts[i][1]; k < b; k++) { v.fromBufferAttribute(P, k); if (v.z > bb.min.z && v.z < bb.max.z && v.y > bb.min.y && v.y < bb.max.y) side = Math.max(side, v.x); } } } }
  sb.geometry.computeBoundingBox(); const hullX = sb.geometry.boundingBox.min.x;   // (the boat herself: her gripes reach in to the spar)
  check(side < hullX - 0.05, `swung out clear of her side and rail (her outermost ${side.toFixed(2)}, the boat from ${hullX.toFixed(2)})`);
  check(!!h && h.heads.length === 2 && h.heads.every((d) => Math.abs(d.x - (bb.min.x + bb.max.x) / 2) < 0.1 && d.z > bb.min.z && d.z < bb.max.z && d.y > bb.max.y + 0.3),
    'hanging under two davit heads, one near each end', h && h.heads.map((d) => [d.x, d.y, d.z].map((n) => +n.toFixed(2))));
  check(!!h && h.heads.every((d) => Math.abs(d.foot.y - deck(d.foot.z)) < 0.05 && d.foot.x > 0 && d.foot.x < side), 'each davit stepped on her deck inside her rail');
  check(!!h && h.heads.every((d) => d.y < jigger.y - 0.3), `the davit heads under her spanker boom (heads ${h && h.heads[0].y.toFixed(2)}, the boom ${jigger.y})`);
  const fb = falls && falls.position.y - falls.scale.y;
  check(!!falls && fb > bb.max.y - 0.3 && fb < h.heads[0].y - 0.3, `on her falls (from ${falls && falls.position.y.toFixed(2)} down to ${fb && fb.toFixed(2)})`);
  const gr = sb.getObjectByName('ship-boat-gripes');
  check(!!gr && gr.visible, 'griped in to the spar at her rail');
  check(bb.min.y > 2.5, `stowed well above the water (her keel at ${bb.min.y.toFixed(2)} m)`);
  const parts = new Set(); sb.traverse((o) => { for (const [n] of (o.userData && o.userData.parts) || []) parts.add(n); });
  check(!parts.has('keel') && !parts.has('lanternpole') && !parts.has('staff'), 'stowed: no daggerboard, lantern post or ensign staff', [...parts]);
  let tris = 0; sb.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  check(tris < 9000, `it costs ${tris} triangles`);
}
refitBoatModel(model0, ocean0.look, { tier: 3, up: {}, look: {} });
check(!model0.root.getObjectByName('ship-boat') && model0.shipsBoat === null, 'a refit to another boat takes it off again');

// ── lowering and hoisting, with the player, the yard and the save stubbed ──
const scene = new THREE.Scene(), ocean = createOcean(scene);
ocean.setWeather({ windSpeed: 4, wave: 0.2 });
const boat = createBoat(scene, ocean, { groundAt: () => -8, spawn: { x: 100, z: 50, heading: 0.7 } });
const said = [];
const player = { mode: 'crew', position: new THREE.Vector3(), prompt: '', near: {}, say: (s) => said.push(s), setMode(m) { this.mode = m; } };
const state = { g: {}, emit() {}, on() {} };
const own = { tier: B, up: {}, look: {} };
const yard = {
  record: own, shown: own, tender: null, refits: 0,
  useTender(r) { this.tender = r ? { ...r } : null; const rec = this.tender || own; this.shown = this.tender ? this.tender : own; refitBoatModel(boat.debug.model, ocean.look, { tier: rec.tier, up: {}, look: {} }); applyTune(boat, rec.tier, {}); this.refits++; },
  ownSpec: () => ({ tier: B, up: {}, look: {} }),
};
yard.useTender(null);
const rowing = createRowing({ scene, boat, player, ocean, state });
const S = createShipsBoat({ scene, state, boat, player, ocean, yard, rowing });
let t = 0;
const step = (n = 1, inp = { rudder: 0, trim: 0, crewed: true }) => { for (let i = 0; i < n; i++) { t += 1 / 30; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(1 / 30, t, inp); S.update(1 / 30, t); } };
const onDeckAt = (lx, lz) => { const h = boat.heading; player.position.set(boat.position.x + lx * Math.cos(h) + lz * Math.sin(h), 2, boat.position.z - lx * Math.sin(h) + lz * Math.cos(h)); };
const prompt = () => { player.prompt = 'E jump overboard'; player.onNear(); return player.prompt; };

step(10);
onDeckAt(q.stand, q.z);
check(!S.canLower().ok && /anchor/i.test(S.canLower().text), `under way it will not go over the side ("${S.canLower().text}")`);
check(prompt() === 'E jump overboard', 'no lower prompt while she is not anchored');
const KK = (k) => `[${k}]`;   // the hint-line's key names (index.html K), here marked so the test sees them used
check(S.hint(KK) === '', 'and the hint-line says nothing of it under way');
boat.restoreRig({ anchor: 1 });
check(boat.anchorState === 'set', 'anchored');
check(prompt() === 'E lower the ship\'s boat', `on deck by the boat at anchor, E says "${prompt()}"`);
onDeckAt(q.stand, q.z + 6);
check(prompt() === 'E jump overboard', 'away from the boat (6 m forward) it does not');
onDeckAt(-q.stand, q.z);
check(prompt() === 'E jump overboard', 'nor across her deck on the starboard side');
check(/^\[E\] by the boat on deck lowers the ship's boat$/.test(S.hint(KK)), `but the hint-line says where E lowers it ("${S.hint(KK)}")`);
player.mode = 'helm'; player.prompt = 'E leave the helm';
check(/leave the helm, then \[E\] by it on deck lowers it/.test(S.hint(KK)), `at her helm too ("${S.hint(KK)}")`);
player.mode = 'crew';
onDeckAt(q.stand, q.z); prompt();
check(S.hint(KK) === '', 'by the boat the prompt says it, not the hint-line as well');
onDeckAt(q.stand, q.z);
const ship0 = { x: boat.position.x, z: boat.position.z, h: boat.heading };
prompt(); player.onInteract(0);
check(S.out && state.g.shipsBoat && state.g.shipsBoat.out === 1, 'E lowers it: the save says it is out');
check(yard.tender && yard.tender.tier === DINGHY && boat.tune.tier === DINGHY, 'the player\'s boat is now the dinghy (the shipyard\'s tender)');
// (Phase 14: the oars stay stowed inside her while she hangs in the davits, and ship once she is in the water: step(130) below)
check(player.mode === 'helm' && !rowing.out, `in the boat, the oars stowed while she hangs (${player.mode}, oars ${rowing.out ? 'out' : 'in'})`);
check(!boat.anchored, 'the boat is not at anchor');
const ship = S.ship;
check(!!ship && ship.parent === scene && Math.hypot(ship.position.x - ship0.x, ship.position.z - ship0.z) < 0.01, 'the ship lies where she was, a model of her own');
check(ship && ship.getObjectByName('ship-boat') && !ship.getObjectByName('ship-boat').visible, 'with her boat gone from its chocks');
check(ship && !!ship.getObjectByName('ships-boat-cable'), 'and her anchor cable down from the bow');
// down on the falls: the dinghy (your boat) starts at the davit heads and settles to the water under them
{ const M = S.debug.ship.model, h = M.shipsBoat.userData.hang, f = M.shipsBoatFalls;
  check(S.debug.anim && S.debug.anim.k === 'down' && boat.position.y > h.drop - 0.3, `she starts down from the davits (your boat ${boat.position.y.toFixed(2)} m up)`);
  step(60); const mid = boat.position.y;
  check(!rowing.out, 'the oars still stowed half way down');
  check(mid > 0.5 && mid < h.drop - 0.5 && f.scale.y > h.fall0 + 0.5, `half way down on her falls (${mid.toFixed(2)} m up, falls ${f.scale.y.toFixed(2)} m)`);
  check(HULL.uHullZ.value.z === 0, 'with no cut in the sea under her while she hangs above it');
  step(70);
  check(Math.abs(boat.position.y) < 0.4 && S.debug.anim && S.debug.anim.k === 'haul', `in the water (${boat.position.y.toFixed(2)}), the falls being hauled up`);
  check(HULL.uHullZ.value.z === 1, 'and the sea cut round her hull again');
  check(rowing.out, 'and the oars go out now she floats');
  step(50);
  check(!S.debug.anim && Math.abs(f.scale.y - h.fall0) < 1e-6, 'and the falls up at the davit heads'); }
check(S.hint(KK) === '', 'with the boat out the hint-line does not offer to lower it');
// her anchor light: lit as your own boat's lantern is (sky.js lights that glass at dusk), dark by day
{ const M = S.debug.ship.model, g = boat.lantern.glass, keep = g.color.clone(), on = new THREE.Color(SHIP.C.glassOn), off = new THREE.Color(SHIP.C.glassOff);
  g.color.copy(on); step(1);
  check(M.lanternMat.color.getHex() === on.getHex() && M.navMat.color.r > 0.99, `at night her anchor light is lit (glass #${M.lanternMat.color.getHexString()})`);
  { const A = SHARED.anchorLamp, w = new THREE.Vector3(); if (M.lantern) M.lantern.getWorldPosition(w);
    check(A && A.k > 0.99 && M.lantern && A.pos.distanceTo(w) < 0.01, `and it shines on the water and her deck: sky.js has her lantern lit at its place (k ${A && A.k.toFixed(2)})`); }
  g.color.copy(off); step(1);
  check(M.lanternMat.color.getHex() === off.getHex() && M.navMat.color.r < 0.25 && SHARED.anchorLamp.k < 0.01, `by day it is dark, with no pool of light (glass #${M.lanternMat.color.getHexString()})`);
  g.color.copy(keep); }
const o0 = S.offSide();
check(o0 && o0.d > SHIPS_BOAT.fend && o0.d < 2.5 && o0.x > 0, `alongside to port, ${o0 && o0.d.toFixed(2)} m off her side`);
check(S.canHoist().ok, 'alongside and still it could be hoisted at once');
// rowing away and back
for (let i = 0; i < 30 * 20; i++) { boat.speed = 1.6; boat.heading = ship0.h + 1.2; step(1); }
const far = S.offSide();
check(far.d > SHIPS_BOAT.reach, `rowed off ${far.d.toFixed(1)} m`);
check(!S.canHoist().ok && /alongside/.test(S.canHoist().text), `away from her it will not hoist ("${S.canHoist().text}")`);
player.prompt = 'E jump overboard'; player.onNear();
check(player.prompt === 'E jump overboard', 'and E does not offer it');
// try to row into her: the boat is fended off her side
const back = (k) => { const m = S.offSide().m; return Math.atan2(ship0.x + Math.sin(ship0.h) * 8 - m.x, ship0.z + Math.cos(ship0.h) * 8 - m.z) + k; };
let least = 99;
for (let i = 0; i < 30 * 30; i++) { boat.heading = back(0); boat.speed = 1.8; step(1); least = Math.min(least, S.offSide().d); }
check(least > SHIPS_BOAT.fend - 0.15, `rowing at her, the boat stays off her side (closest ${least.toFixed(2)} m)`);
boat.speed = 2.5; step(1);
check(!S.canHoist().ok && /fast/i.test(S.canHoist().text), `too fast to hook on ("${S.canHoist().text}")`);
// save and load with the boat out
const boatAt = { x: boat.position.x, z: boat.position.z, h: boat.heading };
const saved = JSON.stringify(state.g);
state.g = JSON.parse(saved); yard.useTender(null); boat.position.x = boatAt.x; boat.position.z = boatAt.z;   // (index.html applyWorld puts the boat back; the yard starts as the ship)
step(2);
check(S.out && yard.tender && yard.tender.tier === DINGHY, 'a saved game with the boat out loads with the boat out');
check(S.ship && S.ship !== ship && !ship.parent && Math.hypot(S.ship.position.x - ship0.x, S.ship.position.z - ship0.z) < 0.01, 'the ship is drawn again where she lay (the old model gone)');
boat.speed = 0.3; step(1);
for (let i = 0; i < 30 * 20 && S.offSide().d > SHIPS_BOAT.reach - 0.5; i++) { boat.heading = back(0); boat.speed = 0.8; step(1); }
boat.speed = 0.2;
player.prompt = 'E jump overboard'; player.onNear();
check(player.prompt === 'E hoist the ship\'s boat aboard', `back alongside, E says "${player.prompt}"`);
player.onInteract(1);
check(!S.out && state.g.shipsBoat.out === 0 && !yard.tender && boat.tune.tier === B, 'E hoists it: the boat is the ship again');
check(Math.hypot(boat.position.x - ship0.x, boat.position.z - ship0.z) < 0.01 && Math.abs(boat.heading - ship0.h) < 1e-6, 'where she lay');
check(boat.anchorState === 'set', 'still at anchor');
check(!S.ship && !ship.parent && SHARED.anchorLamp.k === 0, 'the anchored model is gone, and her light with it');
check(!rowing.out && player.mode === 'helm', 'oars in, at her helm');
{ const M = boat.debug.model, sb1 = M.root.getObjectByName('ship-boat'), h = sb1 && sb1.userData.hang, gr = sb1 && sb1.getObjectByName('ship-boat-gripes');
  check(!!sb1 && sb1.visible && Math.abs(sb1.position.y + h.drop) < 1e-6 && !gr.visible, `she comes up from the water on her falls (${sb1 && sb1.position.y.toFixed(2)})`);
  step(60); check(sb1.position.y < -0.5 && sb1.position.y > -h.drop + 0.5, `half way up (${sb1.position.y.toFixed(2)})`);
  step(70); check(sb1.position.y === 0 && gr.visible && Math.abs(M.shipsBoatFalls.scale.y - h.fall0) < 1e-6, 'the boat is back in her davits, griped in'); }
// a new game while the boat is out puts it back aboard
player.mode = 'crew'; onDeckAt(q.stand, q.z); S.lower(2);
check(S.out, 'lowered again');
state.g = {}; step(2);
check(!S.out && !S.ship && !yard.tender && boat.tune.tier === B, 'a new game: the boat is aboard and the ship is the player\'s boat');
// co-op: solo only for now
boat.restoreRig({ anchor: 1 }); player.mode = 'crew'; onDeckAt(q.stand, q.z);
const Sco = createShipsBoat({ scene, state, boat, player: { ...player, say() {} }, ocean, yard, rowing, net: { mode: 'host' } });
check(!Sco.canLower().ok && /solo/.test(Sco.canLower().text), `in co-op it says so ("${Sco.canLower().text}")`);

console.log(fails ? `${fails} FAILED` : 'all ship\'s boat checks pass');
process.exit(fails ? 1 : 0);
