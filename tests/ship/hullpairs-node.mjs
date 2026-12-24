// Boats of every size against boats of very different sizes, at speed and lying still (hullcontact.js by way of damage.js, the real sea and boats). Node only:
//   node --import ./tests/zone/on-index.mjs tests/ship/hullpairs-node.mjs
// 1. Each of the sixteen boats runs at 6 m/s, square on, into a dinghy, a ketch and a four-masted ship that lie still: her overlap stays small, she is
//    never on the other side, and she never moves further in a frame than her way and the slow push apart allow.
// 2. A ship comes down on her at 2.5 m/s while she lies stopped (she is shoved along: not run through, not thrown), and one is lowered right on top of
//    her (as two boats loaded in one place): eased apart, never faster than the push.
// 3. No touch leaves her sunk: her hull's wear is a scrape's, and one meeting is one scrape.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'style' || k === 'dataset' ? {} : k === 'width' || k === 'height' ? 1 : el()), set: () => true, apply: () => el() });
globalThis.document = globalThis.document || { createElement: () => el(), head: el(), body: el(), addEventListener() {}, querySelector: () => null };
globalThis.addEventListener = globalThis.addEventListener || (() => {}); globalThis.window = globalThis.window || globalThis;
const THREE = await import('three'), { SHARED } = await import('../../shared.js'), { createOcean, createBoat } = await import('../../ocean.js'), { refitBoatModel, hullMaskProfile, HULL_MASK_N } = await import('../../ship.js');
const { TIERS, applyTune } = await import('../../shipyard.js'), { createDamage } = await import('../../damage.js'), { touch, halfOf, TOUCH } = await import('../../hullcontact.js');
let fails = 0; const ok = (c, n, why = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${why ? '  ' + why : ''}`); };
const h = 1 / 30, shapeOf = (k) => { const data = new Float32Array(HULL_MASK_N * 4), z = hullMaskProfile(k, data); return { z0: z.z0, z1: z.z1, half: halfOf({ z0: z.z0, z1: z.z1, data }, HULL_MASK_N) }; };
const others = [4, 9, 13], res = {};
for (let tier = 0; tier < TIERS.length; tier++) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 3, wave: 0.4, chop: 0.4, gust: 0 }); ocean.setRogue(null);
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } }); if (tier) refitBoatModel(boat.debug.model, ocean.look, { tier }); applyTune(boat, tier, {});
  const said = [], wear = { hull: 0, sail: 0 }, yard = { record: { tier, up: {} }, wear: () => wear, addWear: (k, n) => { wear[k] += n; }, shown: null }, root = new THREE.Group(); scene.add(root); const hull = ocean.hulls.add({ object: root, tier: 4 });
  const damage = createDamage({ world: { groundAt: () => -60 }, state: { g: { money: 0 }, emit() {}, on() {}, stat: () => 1, paused: false }, boat, yard, player: { mode: 'helm', say: (s) => said.push(s), position: new THREE.Vector3() }, ocean });
  const Me = shapeOf(tier); let t = 0; const line = []; let good = true;
  const deepNow = (O) => { const T = touch({ x: boat.position.x, z: boat.position.z, h: boat.heading, ...Me, cz: 0, ama: 0 }, { x: root.position.x, z: root.position.z, h: root.rotation.y, ...O }); return T ? T.pen : 0; };
  const go = (secs, O, vx = 0, vz = 0) => { let deep = 0, jump = 0, last = 0; for (let i = 0; i < secs / h; i++) { t += h; SHARED.time.value = t; root.position.x += vx * h; root.position.z += vz * h; root.updateMatrixWorld(true); const x = boat.position.x, z = boat.position.z, v = Math.hypot(boat.speed, boat.debug.st.lee || 0);
    ocean.update(t, boat.position); boat.update(h, t, { rudder: 0, trim: 0, crewed: false }); damage.update(h, t); const d = Math.hypot(boat.position.x - x, boat.position.z - z) / h; jump = Math.max(jump, d - v - Math.hypot(vx, vz)); last = deepNow(O); deep = Math.max(deep, last); } return { deep, jump, last }; };
  for (const other of others) {
    const O = shapeOf(other); hull.tier = other; root.rotation.y = Math.PI / 2; root.position.set(-(O.z0 + O.z1) / 2, 0, 0); said.length = 0; wear.hull = 0; t += 200; go(0.1, O);
    boat.heading = 0; boat.debug.st.yawRate = 0; boat.debug.st.lee = 0; boat.position.set(0, 0, -Me.z1 - 9); boat.speed = 6; const a = go(14, O), past = boat.position.z + (Me.z0 + Me.z1) / 2 > 0 && Math.abs(boat.position.x) < (O.z1 - O.z0) / 2 - 1;
    const one = said.length;
    // a ship comes down on her, stopped, beam on
    boat.position.set(0, 0, -(Me.z0 + Me.z1) / 2); boat.heading = 0; boat.speed = 0; root.position.set(-O.z1 - 12, 0, 0); root.updateMatrixWorld(true); go(0.1, O); const b = go(9, O, 2.5, 0);
    const worn = wear.hull;
    // the other gives way (a trader): shoved along, by weight, and never run over
    hull.push = (x, z) => { root.position.x += x; root.position.z += z; }; root.position.set(-(O.z0 + O.z1) / 2, 0, 0); boat.position.set(0, 0, -Me.z1 - 9); boat.heading = 0; boat.speed = 6; boat.debug.st.yawRate = boat.debug.st.lee = 0; root.updateMatrixWorld(true); const p = go(14, O); hull.push = null; if (!(p.deep < 0.6 && p.jump < 3.2)) { good = false; line.push(`gives way: ${p.deep.toFixed(2)} m deep, ${p.jump.toFixed(1)}`); }
    boat.speed = 0; wear.hull = worn;
    // right on top of her
    root.position.set(boat.position.x, 0, boat.position.z); root.updateMatrixWorld(true); boat.speed = 0; boat.debug.st.lee = 0; const c = go(20, O);
    const fine = a.deep < 0.6 && !past && a.jump < 3 && one <= 1 && b.deep < 0.9 && b.jump < 3.2 && c.last < 0.15 && c.jump < 3.2 && wear.hull <= 8; if (!fine) good = false;
    line.push(`${TIERS[other].id}: into her ${a.deep.toFixed(2)} m deep${past ? ' THROUGH' : ''}, thrown ${a.jump.toFixed(1)}, ${one} scrape; run down ${b.deep.toFixed(2)} m, ${b.jump.toFixed(1)}; on top, after 20 s ${c.last.toFixed(2)} m, ${c.jump.toFixed(1)}; wear ${wear.hull.toFixed(2)}`);
  }
  ok(good, TIERS[tier].id, '\n      ' + line.join('\n      '));
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
