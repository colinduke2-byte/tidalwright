// A ship under the harbour tow meets other boats (tow.js, damage.js hullTick, the real sea and hulls). Node only:
//   node --import ./tests/zone/on-index.mjs tests/fleet/tow-boats-node.mjs
// The barque and the brigantine are towed in to an empty quay with another boat in the way: a trader's ketch that gives way by her weight, and boats
// that lie fast (a dinghy, a brig) square across the track, a little off it and nose on to it. She is never towed through one, never thrown, and gets
// to the anchorage or is let go at anchor, told so; her own tug never stops her.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'style' || k === 'dataset' ? {} : k === 'width' || k === 'height' ? 1 : el()), set: () => true, apply: () => el() });
globalThis.document = globalThis.document || { createElement: () => el(), head: el(), body: el(), addEventListener() {}, querySelector: () => null };
globalThis.addEventListener = globalThis.addEventListener || (() => {}); globalThis.window = globalThis.window || globalThis;
const THREE = await import('three'), { SHARED } = await import('../../shared.js'), { createOcean, createBoat } = await import('../../ocean.js'), { refitBoatModel, hullMaskProfile, HULL_MASK_N } = await import('../../ship.js');
const { tierOf, applyTune } = await import('../../shipyard.js'), { createTow, TOW } = await import('../../tow.js'), { createDamage } = await import('../../damage.js'), { touch, halfOf } = await import('../../hullcontact.js');
let fails = 0; const ok = (c, n, i = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${i}`); };
const shapeOf = (k) => { const data = new Float32Array(HULL_MASK_N * 4), z = hullMaskProfile(k, data); return { z0: z.z0, z1: z.z1, half: halfOf({ z0: z.z0, z1: z.z1, data }, HULL_MASK_N) }; };
const berth = (s) => ({ id: `q:${s}`, name: 'test quay', ox: s * 2.25, oz: 0, ax: 0, az: 1, nx: s, nz: 0, a0: 0, a1: 40, y: 1, cleats: [], fenders: [] }), docking = { berths: () => [berth(1), berth(-1)] };
function run(ship, other, off, ang, gives) {
  const world = { groundAt: (x, z) => (z < 40 ? -3 : -30) }, scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 1, wave: 0.1 }); ocean.setRogue(null);
  const boat = createBoat(scene, ocean, { groundAt: world.groundAt, spawn: { x: 0, z: 40 + TOW.inOff + 200, heading: Math.PI } }), tier = tierOf(ship), said = [], wear = { hull: 0, sail: 0 }, own = { tier, up: {}, look: {} };
  refitBoatModel(boat.debug.model, ocean.look, { tier, up: {}, look: {} }); applyTune(boat, tier, {});
  const state = { g: { money: 1000 }, emit() {}, on() {}, stat: () => 1, paused: false, addMoney(n) { this.g.money += n; } }, player = { mode: 'helm', say: (s) => said.push(s), position: new THREE.Vector3() }, yard = { shown: own, record: own, tender: null, wear: () => wear, addWear: (k, n) => { wear[k] += n; } };
  const damage = createDamage({ world, state, boat, yard, player, ocean }), tow = createTow({ scene, state, boat, player, world, yard, docking, ocean }), Me = shapeOf(tier); let t = 0;
  const step = () => { t += 1 / 30; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(1 / 30, t, { rudder: 0, trim: 0, crewed: true }); tow.update(1 / 30, t); if (root) root.updateMatrixWorld(true); damage.update(1 / 30, t); };
  let root = null; step(); const r = tow.call(); if (!r.ok) return { err: r.text };
  let O = null, moved = 0; if (other >= 0) { O = shapeOf(other); root = new THREE.Group(); scene.add(root); root.rotation.y = ang; root.position.set(off - Math.sin(ang) * (O.z0 + O.z1) / 2, 0, 40 + TOW.inOff + 110 - Math.cos(ang) * (O.z0 + O.z1) / 2); const h = ocean.hulls.add({ object: root, tier: other }); if (gives) h.push = (x, z) => { root.position.x += x; root.position.z += z; moved += Math.hypot(x, z); }; }
  let met = false, deep = 0, jump = 0, secs = 0; while (tow.on && secs < 900) { const x = boat.position.x, z = boat.position.z; step(); if (damage.lastTouch) met = true; secs += 1 / 30; jump = Math.max(jump, Math.hypot(boat.position.x - x, boat.position.z - z) * 30);
    if (O) { const T = touch({ x: boat.position.x, z: boat.position.z, h: boat.heading, ...Me, cz: 0, ama: 0 }, { x: root.position.x, z: root.position.z, h: ang, ...O }); if (T) deep = Math.max(deep, T.pen); } }
  return { met, secs: Math.round(secs), deep: +deep.toFixed(2), jump: +jump.toFixed(1), end: said[said.length - 1], hits: said.filter((s) => /scraped/.test(s)).length, at: [Math.round(boat.position.x), Math.round(boat.position.z)], moved: +moved.toFixed(1), wear: +wear.hull.toFixed(1), on: tow.on };
}
for (const ship of ['barque', 'brig']) {
  const a = run(ship, -1); ok(a.secs < 600 && a.hits === 0 && Math.abs(a.at[1] - (40 + TOW.inOff)) < 5 && /at anchor off the test quay/.test(a.end || ''), `${ship}: nothing in the way: in to anchor as before`, JSON.stringify(a));
  for (const [n, o, off, ang, g] of [['a ketch under way gives way', 9, 3, Math.PI / 2, true], ['a dinghy lying fast', 4, 1, Math.PI / 2, false], ['a brig lying fast across the track', 12, 0, Math.PI / 2, false], ['a brig lying fast, nose on', 12, 2, 0, false], ['a brig lying fast, clipped', 12, 14, Math.PI / 2, false]]) {
    const b = run(ship, tierOf ? o : o, off, ang, g); ok(!b.err && !b.on && b.deep < 0.35 && b.jump < 5 && /at anchor off the test quay|tug stops short/.test(b.end || '') && b.hits <= 3 && b.met, `${ship}: ${n}`, JSON.stringify(b)); }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
