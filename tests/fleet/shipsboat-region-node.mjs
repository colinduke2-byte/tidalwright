// The ship's boat and the region's ring (Phase 14, audit C14; shipsboat.js cross and canLower), headless in node:
//   node --import ./tests/zone/on-index.mjs tests/fleet/shipsboat-region-node.mjs
// 1. The bug as it was: with the boat out, the region changing under it (the loader's leave) leaves no record here, so the
//    player's boat turns back into the ship far from her anchor; a second lowering then wrote over the ship's saved place.
//    Now the boat will not go over the side while a record is out in any region, and the record is kept as it was.
// 2. The ring: the loader asks cross() first (index.html canCross). With the boat out it says no, puts the boat back on this
//    side of the ring (40 m in from where the loader turns), stops her, and says why at most every 4 s. A swimmer is put
//    back the same way. With the boat aboard it says yes and moves nothing.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel } = await import('../../ship.js');
const { tierOf, applyTune } = await import('../../shipyard.js');
const { createShipsBoat, shipsBoatOf, TURN_BACK } = await import('../../shipsboat.js');
const { createRowing } = await import('../../rowing.js');
const Rg = await import('../../region.js');
const { default: OPEN } = await import('../../regions/open/region.js');
const { default: HOME } = await import('../../regions/home/region.js');
const B = tierOf('brig');
let fails = 0;
const check = (ok, text, extra) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${!ok && extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`); if (!ok) fails++; };

const scene = new THREE.Scene(), ocean = createOcean(scene);
ocean.setWeather({ windSpeed: 4, wave: 0.2 });
const boat = createBoat(scene, ocean, { groundAt: () => -8, spawn: { x: 100, z: 50, heading: 0.7 } });
const said = [];
const player = { mode: 'crew', position: new THREE.Vector3(), velocity: new THREE.Vector3(), prompt: '', near: {}, say: (s) => said.push(s), setMode(m) { this.mode = m; } };
const state = { g: {}, emit() {}, on() {} };
const own = { tier: B, up: {}, look: {} };
const yard = {
  record: own, shown: own, tender: null,
  useTender(r) { this.tender = r ? { ...r } : null; const rec = this.tender || own; this.shown = this.tender ? this.tender : own; refitBoatModel(boat.debug.model, ocean.look, { tier: rec.tier, up: {}, look: {} }); applyTune(boat, rec.tier, {}); },
  ownSpec: () => ({ tier: B, up: {}, look: {} }),
};
yard.useTender(null);
const rowing = createRowing({ scene, boat, player, ocean, state });
const S = createShipsBoat({ scene, state, boat, player, ocean, yard, rowing });
const q = shipsBoatOf(B);
let t = 0;
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 30; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(1 / 30, t, { rudder: 0, trim: 0, crewed: true }); S.update(1 / 30, t); } };
const onDeckAt = (lx, lz) => { const h = boat.heading; player.position.set(boat.position.x + lx * Math.cos(h) + lz * Math.sin(h), 2, boat.position.z - lx * Math.sin(h) + lz * Math.cos(h)); };

step(5);
boat.restoreRig({ anchor: 1 });
onDeckAt(0.5, q.z);
check(S.lower(t).ok && S.out, 'at home, at anchor, the ship\'s boat goes over the side');
const kept = JSON.stringify(state.g.shipsBoat);

// ── 1. the region changes under the boat (as the loader's leave did) ──
Rg.setRegion(OPEN); step(2);
check(!S.out, '(on the open sea the record is not here: the old road)');
boat.restoreRig({ anchor: 1 }); player.mode = 'crew'; onDeckAt(0.5, q.z);
const c = S.canLower();
check(!c.ok && /already in the water/.test(c.text), `a second lowering is refused ("${c.text}")`);
S.lower(t);
check(JSON.stringify(state.g.shipsBoat) === kept, 'and the ship\'s saved place is not written over');
Rg.setRegion(HOME); step(2);
check(S.out && yard.tender && yard.tender.tier === q.tier, 'back in her region the boat is out again, the ship where she lay');

// ── 2. the ring ──
check(typeof S.cross === 'function', 'shipsboat.js answers the loader (cross)');
const R = { id: 'home', at: { x: 0, z: 0 }, ring: 1000 }, HY = 500;
player.mode = 'helm'; boat.position.set(1580, 0, 0); boat.speed = 1.5; said.length = 0;
const ok1 = S.cross('leave', R, HY, t);
check(ok1 === false, 'with the boat out the loader may not leave the region');
check(Math.abs(Math.hypot(boat.position.x, boat.position.z) - (R.ring + HY - 40)) < 1e-6 && boat.speed === 0, `the boat is put back inside the ring and stopped (${boat.position.x.toFixed(1)} m)`);
S.cross('leave', R, HY, t + 1);
check(said.length === 1 && said[0] === TURN_BACK && TURN_BACK.length > 0, `it says why, once in 4 s ("${said[0]}")`);
player.mode = 'swim'; player.position.set(0, 0, -1700); player.velocity.set(0, 0, -1);
check(S.cross('leave', R, HY, t + 2) === false && Math.abs(player.position.z + (R.ring + HY - 40)) < 1e-6 && player.velocity.z === 0, 'a swimmer is put back the same way');
player.mode = 'helm'; boat.position.set(900, 0, 0);
check(S.cross('arrive', R, HY, t + 3) === false && Math.abs(boat.position.x - (R.ring + 40)) < 1e-6, 'and kept out of a region it would arrive in');
// hoisted, the ship crosses as before
player.mode = 'helm';
const r = state.g.shipsBoat; boat.position.set(r.x, 0, r.z); boat.heading = r.h; boat.speed = 0;
state.g.shipsBoat = { out: 0 }; step(2);
check(!S.out && !yard.tender, '(the boat aboard)');
boat.position.set(1580, 0, 0);
check(S.cross('leave', R, HY, t + 9) === true && boat.position.x === 1580, 'with the boat aboard the ship crosses, and nothing is moved');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
