// What the contact checks and the other boats' ride cost a frame, on the CPU, in a harbour as full as Gullhaven's: ten hulls near her, seven
// on moorings, a quay beside her, ten boats riding. Node only; the limit is far under a frame's share: node tests/ship/contact-cost-node.mjs
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'style' || k === 'dataset' ? {} : k === 'width' || k === 'height' ? 1 : el()), set: () => true, apply: () => el() });
globalThis.document = globalThis.document || { createElement: () => el(), head: el(), body: el(), addEventListener() {}, querySelector: () => null };
globalThis.addEventListener = globalThis.addEventListener || (() => {}); globalThis.window = globalThis.window || globalThis;
const THREE = await import('three');
const { SHARED } = await import('../../shared.js'), { createOcean, createBoat } = await import('../../ocean.js'), { applyTune } = await import('../../shipyard.js'), { createDamage } = await import('../../damage.js'), { createRide } = await import('../../boatride.js');
const med = (a) => a.sort((x, y) => x - y)[a.length >> 1], best = (a) => a.sort((x, y) => x - y)[Math.floor(a.length * 0.1)];
const make = (full) => {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 7, wave: 1, chop: 1, gust: 0 });
  const ground = (x, z) => (full && x > 6 && x < 14 && Math.abs(z) < 30 ? 1 : -12), boat = createBoat(scene, ocean, { groundAt: ground, spawn: { x: 0, z: 0, heading: 0 } }); applyTune(boat, 0, {});
  const damage = createDamage({ world: { groundAt: ground }, state: { g: { money: 0 }, emit() {}, on() {}, stat: () => 1, paused: false }, boat, yard: { record: { tier: 0, up: {} }, wear: () => ({ hull: 0, sail: 0 }), addWear() {}, shown: null }, player: { mode: 'helm', say() {}, position: new THREE.Vector3() }, ocean });
  if (full) { for (let i = 0; i < 10; i++) { const g = new THREE.Group(); g.position.set(-12 - i * 7, 0, (i % 3) * 14 - 14); g.updateMatrixWorld(true); scene.add(g); ocean.hulls.add({ object: g, tier: i % 8 }); }
    const S = Array.from({ length: 7 }, (_, i) => ({ id: 'm' + i, name: '', x: -8, z: 12 + i * 9, h: i, z0: -2.5, z1: 2.5, half: (z) => 0.9 - 0.1 * z * z })); damage.addSolidSource(() => S); }
  return { ocean, boat, damage };
};
const time = (full) => { const W = make(full), D = [], B = []; let t = 0; for (let i = 0; i < 4000; i++) { t += 1 / 60; SHARED.time.value = t; W.ocean.update(t, W.boat.position); W.boat.position.set(full ? 5.2 : 0, W.boat.position.y, 0); W.boat.heading = 0; W.boat.speed = 0; const a = performance.now(); W.boat.update(1 / 60, t, { rudder: 0, trim: 0, crewed: true }); const b = performance.now(); W.damage.update(1 / 60, t); const c = performance.now(); if (i > 800) { B.push((b - a) * 1000); D.push((c - b) * 1000); } } return { D: med(D.slice()), Db: best(D), B: best(B), ocean: W.ocean }; };
const none = time(false), full = time(true), rides = Array.from({ length: 10 }, (_, i) => createRide(['sloop', 'cutter', 'smack', 'lugger'][i % 4], 3 + i % 4, 1.5)), R = []; let t = 0;
for (let i = 0; i < 4000; i++) { t += 1 / 60; const a = performance.now(); rides.forEach((r, k) => r.step(1 / 60, full.ocean, t, k * 11, 40, k, 0.05)); if (i > 800) R.push((performance.now() - a) * 1000); }
const ride = med(R), touch = full.D - none.D, wall = Math.max(0, full.B - none.B), sum = ride + touch + wall;
console.log(`contact with boats ${touch.toFixed(0)} us, with the quay ${wall.toFixed(0)} us, ten boats' ride ${ride.toFixed(0)} us: ${sum.toFixed(0)} us a frame (the damage step in all ${full.D.toFixed(1)} us against ${none.D.toFixed(1)} alone; her own step ${full.B.toFixed(0)} against ${none.B.toFixed(0)})`);
const good = sum < 300; console.log(good ? 'ALL PASS' : 'FAIL  over 300 us'); process.exit(good ? 0 : 1);
