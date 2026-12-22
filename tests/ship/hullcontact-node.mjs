// Hulls against hulls (hullcontact.js, by way of damage.js, with the real ocean and boats). Node only:
//   node --import ./tests/zone/on-index.mjs tests/ship/hullcontact-node.mjs
// 1. The shapes: a point in a hull is found, and the way out leads out.
// 2. For every boat: she sails into a lying brig nose on, at an angle and alongside; she never goes through, never gains speed, is never
//    thrown (no step longer than her own way and the easing), and gets clear again under sail.
// 3. Wear and words: a hard meeting gives one hit in the approved words, a gentle one none; a boat made fast, a guest's copy and a boat lying
//    still are left alone; a trader gives way by weight; ice stops her and turns her and she slides off.
// 4. Region quays (integrate.js createQuayGround).
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'style' || k === 'dataset' ? {} : k === 'width' || k === 'height' ? 1 : el()), set: () => true, apply: () => el() });
globalThis.document = globalThis.document || { createElement: () => el(), head: el(), body: el(), addEventListener() {}, querySelector: () => null };
globalThis.addEventListener = globalThis.addEventListener || (() => {}); globalThis.window = globalThis.window || globalThis;
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel } = await import('../../ship.js');
const { TIERS, applyTune } = await import('../../shipyard.js');
const { createDamage, addObstacleSource } = await import('../../damage.js');
const { pointInHull, touch } = await import('../../hullcontact.js');
const { createQuayGround } = await import('../../integrate.js');
let fails = 0; const ok = (c, name, why = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  ' + why}`); };
let now = 0;   // the clock of the world being stepped
const h = 1 / 30, TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU), clamp = (x, a, b) => Math.max(a, Math.min(b, x));

{ const S = { x: 3, z: -2, h: 0.7, z0: -4, z1: 6, half: (z) => 1.5 * Math.sqrt(Math.max(0, 1 - (z / 6.5) ** 2)) }, o = {}; let bad = 0, n = 0;
  for (let i = 0; i < 4000; i++) { const x = 3 + (((i * 0.618) % 1) - 0.5) * 16, z = -2 + (((i * 0.7548) % 1) - 0.5) * 16; pointInHull(S, x, z, 0.3, o); if (!(o.pen > 0)) continue; n++;
    let px = x, pz = z; for (let k = 0; k < 12 && o.pen > 0; k++) { px += o.nx * (o.pen + 1e-4); pz += o.nz * (o.pen + 1e-4); pointInHull(S, px, pz, 0.3, o); } if (o.pen > 0.02) bad++; }
  ok(n > 100 && !bad, `${n} points inside a hull: the way out leads out`, `${bad} do not`); }

function world(tier, other = 12, set = {}) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 7, wave: 1, chop: 1, gust: 0 }); ocean.setRogue(null);
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } });
  if (tier) refitBoatModel(boat.debug.model, ocean.look, { tier }); applyTune(boat, tier, {}); boat.autoTrim = true;
  const root = new THREE.Group(); scene.add(root); const hull = ocean.hulls.add({ object: root, tier: other });
  const said = [], wear = { hull: 0, sail: 0 };
  const yard = { record: { tier, up: {} }, wear: () => wear, addWear: (k, n) => { wear[k] += n; }, shown: null };
  const state = { g: { money: 0 }, emit() {}, on() {}, stat: () => 1, paused: false };
  const damage = createDamage({ world: { groundAt: () => -60 }, state, boat, yard, player: { mode: 'helm', say: (s) => said.push(s), position: new THREE.Vector3() }, ocean, ...set });
  let t = 0;
  const step = (inp) => { t += h; now = t; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(h, t, inp); damage.update(h, t); };
  const place = (x, z, a, v) => { boat.position.set(x, 0, z); boat.heading = a; boat.speed = v; };
  return { scene, ocean, boat, root, hull, damage, said, wear, step, place, state, dir: ocean.windAt(0).dir };
}
const at = { get: (W) => ({ x: W.boat.position.x, z: W.boat.position.z }) };
for (let tier = 0; tier < TIERS.length; tier++) {
  const W = world(tier), { boat, root } = W, beam = W.dir + Math.PI - Math.PI / 2, L = TIERS[tier].lengthM || 8; let line = [], good = true;
  for (const [what, off, v] of [['nose on', 90, 4], ['at 45 degrees', 45, 4], ['nearly alongside', 12, 4]]) {
    boat.speed = 0; boat.debug.st.yawRate = 0; boat.debug.st.lee = 0; W.said.length = 0;
    root.position.set(0, 0, 0); root.rotation.set(0, beam + off * Math.PI / 180, 0); root.updateMatrixWorld(true);
    const G = boat.debug.model.geom, bow = (G && G.bow) || L * 0.5; W.place(-Math.sin(beam) * (bow + 14), -Math.cos(beam) * (bow + 14), beam, v);
    let deep = 0, worst = 0, vmax = 0, touched = 0, clear = 0, p = at.get(W);
    for (let n = 0; n < 90 / h; n++) {
      const v0 = Math.abs(boat.speed), e = wrap(boat.heading - beam);
      W.step({ rudder: touched ? (Math.abs(boat.twa) < 1.2 && now - W.damage.lastTouch.t > 2 ? -Math.sign(boat.twa) : clamp(-boat.yawRate, -0.3, 0.3)) : clamp(-3 * e - 1.5 * boat.yawRate, -1, 1), trim: 0, crewed: true });
      const q = at.get(W), jump = Math.hypot(q.x - p.x, q.z - p.z); p = q; const T = W.damage.lastTouch;
      if (T && T.t > n * h - 0.05 && touched === 0) touched = n; if (touched) vmax = Math.max(vmax, Math.abs(boat.speed) - v0);
      worst = Math.max(worst, jump / h - v0);
      const d = W.probe ? W.probe() : 0; deep = Math.max(deep, d);
      if (touched && Math.hypot(q.x, q.z) > bow + 26) { clear = (n - touched) * h; break; }
    }
    if (!touched || !clear || worst > 2.5 || vmax > 0.6) good = false;
    line.push(`${what}: clear in ${clear ? clear.toFixed(0) + ' s' : 'NEVER'}${worst > 2.5 ? ` thrown ${worst.toFixed(1)} m/s` : ''}${vmax > 0.6 ? ` gained ${vmax.toFixed(1)}` : ''}${touched ? '' : ' (no touch)'} hits ${W.said.length}`);
  }
  ok(good, `${TIERS[tier].id}: ${line.join('; ')}`);
}
{ // through her? the sloop at 6 m/s onto a dinghy and a brig, sampled every step
  for (const other of [4, 12]) { const W = world(0, other), a = W.dir + Math.PI / 2; W.root.rotation.y = a + Math.PI / 2; W.root.updateMatrixWorld(true); W.place(-Math.sin(a) * 25, -Math.cos(a) * 25, a, 6);
    let most = 0; const P = W.hull; for (let n = 0; n < 300; n++) { W.boat.speed = Math.max(W.boat.speed, n < 60 ? 6 : 0); W.step({ rudder: 0, trim: 0, crewed: true });
      const f = { x: W.boat.position.x + Math.sin(W.boat.heading) * 3.6, z: W.boat.position.z + Math.cos(W.boat.heading) * 3.6 }; most = Math.max(most, f.x * Math.sin(a) + f.z * Math.cos(a)); if (Math.hypot(f.x, f.z) > 6) most = Math.min(most, 5); if (W.said.length) break; }
    ok(most < 1.5 && W.said.length === 1 && /^You scraped alongside another boat at \d+ knots?\./.test(W.said[0]), `the sloop at 6 m/s stops at the side of the ${TIERS[other].id}: "${W.said[0]}"`, `${most.toFixed(2)} ${W.said}`); } }
{ const W = world(0, 12), a = W.dir + Math.PI / 2; W.root.rotation.y = a + Math.PI / 2; W.root.updateMatrixWorld(true); W.place(-Math.sin(a) * 10, -Math.cos(a) * 10, a, 1); for (let n = 0; n < 400 && !W.damage.lastTouch; n++) { W.boat.speed = 0.8; W.step({ rudder: 0, trim: 0, crewed: true }); }
  ok(W.damage.lastTouch && !W.said.length && W.wear.hull === 0, 'a gentle meeting leaves no mark and says nothing'); }
for (const [name, set, prep] of [['made fast', {}, (W) => { W.boat.moor = { on: true }; }], ['a guest\'s copy', { net: { mode: 'guest', hostPresence: () => null, request() {} } }, () => {}]]) {
  const W = world(0, 12, set); prep(W); W.root.updateMatrixWorld(true); W.place(0.5, 0, 0, 0); const x = W.boat.position.x; W.damage.update(h, 1); ok(W.boat.position.x === x && !W.damage.lastTouch, `${name}: left alone`); }
{ const W = world(0, 12); let gx = 0; W.hull.name = 'the Test'; W.hull.push = (dx, dz) => { gx += Math.hypot(dx, dz); }; W.root.updateMatrixWorld(true); W.place(0.6, 0, 0, 0);
  for (let n = 0; n < 60; n++) W.step({ rudder: 0, trim: 0, crewed: false }); ok(gx >= 0 && gx < 0.2 && Math.abs(W.boat.position.x) > 1.5, `overlapping at rest she is eased off (${W.boat.position.x.toFixed(1)} m aside), the brig hardly moves (${gx.toFixed(3)} m)`); }
{ const W = world(0, 12); W.hull.on = false; const berg = { id: 'b', name: 'the ice', x: 0, z: 0, r: 6, vx: 0, vz: 0 }, rm = addObstacleSource(() => [berg]), a = W.dir + Math.PI / 2; W.place(-Math.sin(a) * 25, -Math.cos(a) * 25, a, 5); let hitAt = 0, clear = 0;
  for (let n = 0; n < 60 / h; n++) { W.step({ rudder: 0, trim: 0, crewed: true }); if (W.damage.lastObstacle && !hitAt) hitAt = n; if (hitAt && Math.hypot(W.boat.position.x, W.boat.position.z) > 20) { clear = (n - hitAt) * h; break; } }
  rm(); ok(hitAt && clear && W.said.length >= 1 && W.said.length <= 2, `ice: she meets it, is told once, and slides clear in ${clear.toFixed(0)} s`, `${hitAt} ${clear} ${W.said.join('|')}`); }
{ const rec = { id: 'q', region: 'north', loaded: true, docks: [{ berth: { x0: 10, z0: 0, dx: 1, dz: 0, len: 20, w: 4, head: 6, headW: 8 } }] }, isles = [rec, { id: 'home', loaded: true, docks: [{ berth: { x0: -50, z0: 0, dx: 1, dz: 0, len: 20, w: 4 } }] }], G = createQuayGround({ islands: isles }, (r) => r.region === 'north');
  ok(G(20, 0) === 1 && G(20, 6) === null && G(-45, 0) === null, 'a region\'s quay is solid, the home docks are not there'); rec.loaded = false; ok(G(20, 0) === null, '... and gone when its island is not built'); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
