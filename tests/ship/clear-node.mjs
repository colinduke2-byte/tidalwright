// No boat is ever pinned: every boat is sailed onto a quay and onto a lying brig, nose on, at 45 degrees and lying alongside, with the wind from every
// side, and has to get clear again under sail with ordinary helm (one hand, no oars, no anchor). Node only:
//   node --import ./tests/zone/on-index.mjs tests/ship/clear-node.mjs [--tier=13,15] [--dirs=8] [--what=quay,hull] [--list]
// The helm: once she has touched she steers for the nearest heading that leads away from the thing and is not into the wind.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'style' || k === 'dataset' ? {} : k === 'width' || k === 'height' ? 1 : el()), set: () => true, apply: () => el() });
globalThis.document = globalThis.document || { createElement: () => el(), head: el(), body: el(), addEventListener() {}, querySelector: () => null };
globalThis.addEventListener = globalThis.addEventListener || (() => {}); globalThis.window = globalThis.window || globalThis;
const THREE = await import('three');
const { SHARED } = await import('../../shared.js'), { createOcean, createBoat } = await import('../../ocean.js'), { refitBoatModel, hullMaskProfile } = await import('../../ship.js');
const { TIERS, applyTune, createSailPlan } = await import('../../shipyard.js'), { createDamage } = await import('../../damage.js');
const opt = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || `--${n}=${d}`).slice(n.length + 3), LIST = process.argv.includes('--list');
const only = opt('tier', '') ? opt('tier', '').split(',').map(Number) : TIERS.map((T, i) => i), DIRS = +opt('dirs', 8), WHAT = opt('what', 'quay,hull').split(',');
const TRACE = +opt('trace', 0), LIMIT = 120, h = 1 / 30, TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU), cl = (x) => Math.max(-1, Math.min(1, x));
const QUAY = { half: 4, long: 30 };   // a quay 8 m wide and 60 m long about the origin, lying along `ax`; its long face looks along `ax` + 90 degrees
let fails = 0; const ok = (c, name, why = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  ' + why}`); };
const MASK = new Float32Array(4 * 24);

function rig(tier) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: +opt('wind', 7), wave: 0.6, chop: 0.6, gust: 0 }); ocean.setRogue(null);
  const W = { quay: false, ax: 0, said: 0 }, ground = (x, z) => { if (!W.quay) return -60; const s = Math.sin(W.ax), c = Math.cos(W.ax), u = x * s + z * c, v = x * c - z * s; return Math.abs(u) < QUAY.long && Math.abs(v) < QUAY.half ? 1 : -12; };
  const boat = createBoat(scene, ocean, { groundAt: ground, spawn: { x: 0, z: 200, heading: 0 } });
  if (tier) refitBoatModel(boat.debug.model, ocean.look, { tier }); applyTune(boat, tier, {}); const plan = createSailPlan(boat, tier); if (plan) plan.auto = true; boat.autoTrim = true;
  const root = new THREE.Group(); scene.add(root); const hull = ocean.hulls.add({ object: root, tier: 12 });
  const damage = createDamage({ world: { groundAt: ground }, state: { g: { money: 0 }, emit() {}, on() {}, stat: () => 1, paused: false }, boat, yard: { record: { tier, up: {} }, wear: () => ({ hull: 0, sail: 0 }), addWear() {}, shown: null }, player: { mode: 'helm', say: () => { W.said++; }, position: new THREE.Vector3() }, ocean });
  let t = 0; W.step = (rudder) => { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.update(h, t, { rudder, trim: 0, crewed: true }); damage.update(h, t); };
  return Object.assign(W, { ocean, boat, root, hull, damage, ground, dir: ocean.windAt(0).dir, get t() { return t; } });
}
/** One try: `on` where the wind comes from round the face (0: off the face's own side ...), `off` her angle to the face. Returns { s, why }. */
function trial(W, tier, what, k, off) {
  const { boat } = W, st = boat.debug.st, G = boat.debug.model.geom, bow = (G && G.bow) || 3.6, P = (TIERS[tier].id === 'fjordboat' || TIERS[tier].id === 'barque' ? 70 : 62) * Math.PI / 180;
  const nor = W.dir + TAU * k / DIRS, ax = nor - Math.PI / 2;   // nor: out of the face; k = 0: the wind blows off the face, straight away from it
  W.quay = what === 'quay'; W.ax = ax; W.hull.on = what === 'hull'; W.root.position.set(0, 0, 0); W.root.rotation.set(0, ax, 0); W.root.updateMatrixWorld(true);
  const a = nor + Math.PI + (90 - off) * Math.PI / 180, half = what === 'quay' ? QUAY.half : 2.4;
  st.lee = st.yawRate = 0; st.bump = 0; st.wallNear = 0; W.said = 0; st.hoist = 1; boat.heading = a; boat.speed = 3;
  boat.position.set(Math.sin(nor) * half - Math.sin(a) * (bow + 1.5), 0, Math.cos(nor) * half - Math.cos(a) * (bow + 1.5));
  const T0 = W.damage.lastTouch, st0 = hullMaskProfile(tier, MASK); let deep = 0, touched = 0, goal = null, vmax = 0, thrown = 0, in_ = 0;
  if (!off) { touched = 1; boat.speed = 0; const v = half + TIERS[tier].beam * 0.5 + (TIERS[tier].id === 'outrigger' ? 1.6 : 0) + 0.05; boat.position.set(Math.sin(nor) * v, 0, Math.cos(nor) * v); }   // lying alongside, sails up, whatever the wind does
  for (let n = 1; n < LIMIT / h; n++) {
    const px = boat.position.x, pz = boat.position.z, v0 = Math.hypot(boat.speed, st.lee);
    if (!touched) { boat.speed = Math.max(boat.speed, 2.5); boat.heading = a; W.step(0); const u = Math.sin(boat.heading), w = Math.cos(boat.heading), T = W.damage.lastTouch; if ((what === 'hull' && T !== T0) || (what === 'quay' && st.wallNear > 1.9)) touched = n; if (n > 10 / h) return { s: 0, why: 'no touch' }; continue; }
    if (!goal || (n - touched) % 90 === 0) {   // (she looks again every three seconds)
      let best = 9; for (let i = 0; i < 48; i++) { const g = i * TAU / 48; if (Math.cos(g - nor) < 0.3 || Math.abs(wrap(W.dir + Math.PI - g)) < P) continue; const e = Math.abs(wrap(g - boat.heading)) + (goal && Math.abs(wrap(g - goal.a)) > 0.8 ? 0.5 : 0); if (e < best) { best = e; goal = { a: g }; } }
    }
    W.step(cl(3 * wrap(goal.a - boat.heading) - 1.2 * boat.yawRate));
    const mv = Math.hypot(boat.position.x - px, boat.position.z - pz) / h; thrown = Math.max(thrown, mv - v0); vmax = Math.max(vmax, Math.hypot(boat.speed, st.lee) - v0);
    // clear: every part of her hull 2.5 m from the thing, for two seconds, and she is sailing
    const s = Math.sin(ax), c = Math.cos(ax), L = what === 'quay' ? QUAY.long : 10; let gap = 99;
    for (let i = 0; i <= 8; i++) { const z = st0.z0 + (st0.z1 - st0.z0) * i / 8, x = boat.position.x + Math.sin(boat.heading) * z, y = boat.position.z + Math.cos(boat.heading) * z, du = Math.abs(x * s + y * c) - L, dv = Math.abs(x * c - y * s) - half; gap = Math.min(gap, (du > 0 && dv > 0 ? Math.hypot(du, dv) : Math.max(du, dv)) - TIERS[tier].beam * 0.5 * (i % 8 ? 1 : 0.2)); }
    deep = Math.min(deep, gap); in_ = gap > 2.5 && boat.speed > 0.8 ? in_ + h : 0;
    if (TRACE && (n - touched) % (15 * TRACE) === 1) console.log(`   ${((n - touched) * h).toFixed(1)} s  gap ${gap.toFixed(1)} u ${(boat.position.x * s + boat.position.z * c).toFixed(1)} v ${(boat.position.x * c - boat.position.z * s).toFixed(1)} off the face ${(wrap(boat.heading - ax) * 57.3).toFixed(0)} goal ${(wrap(goal.a - ax) * 57.3).toFixed(0)} speed ${boat.speed.toFixed(2)} lee ${st.lee.toFixed(2)} yaw ${st.yawRate.toFixed(2)} twa ${(boat.twa * 57.3).toFixed(0)}`);
    if (in_ >= 2) return { s: Math.max(0, (n - touched) * h - 2), why: '', thrown, vmax, deep };
  }
  return { s: LIMIT, why: `pinned at ${boat.position.x.toFixed(0)},${boat.position.z.toFixed(0)} v ${boat.speed.toFixed(1)} twa ${(boat.twa * 57.3).toFixed(0)}`, thrown, vmax, deep };
}
for (const tier of only) {
  const W = rig(tier), out = []; let worst = 0, bad = [], sum = 0, n = 0, thrown = 0, gain = 0, deep = 0;
  const slow = {}, at45 = []; for (const what of WHAT) for (const off of opt('off', '90,45,0').split(',').map(Number)) { const row = []; for (let k = 0; k < DIRS; k++) { if (opt('k', '') && +opt('k', '') !== k) continue; const r = trial(W, tier, what, k, off); row.push(r.s.toFixed(0) + (r.deep < -1.2 ? '(' + r.deep.toFixed(1) + ')' : '')); if (r.why) bad.push(`${what} ${off} wind ${k}: ${r.why}`); worst = Math.max(worst, r.s); sum += r.s; n++; if (off === 45) at45.push(r.s); thrown = Math.max(thrown, r.thrown || 0); gain = Math.max(gain, r.vmax || 0); deep = Math.min(deep, r.deep || 0); } slow[what + off] = row.join(' '); }
  const big = TIERS[tier].lengthM > 20, most = +opt('wind', 7) === 7 ? 40 : 90;
  for (const r of at45) if (r > (big ? 30 : 20) && most === 40) bad.push(`${r.toFixed(0)} s at 45 degrees`); if (worst > most) bad.push(`${worst.toFixed(0)} s`);
  ok(!bad.length && thrown < (most === 40 ? 2.6 : 4.5) && gain < 0.8, `${TIERS[tier].id}: clear every time, ${(sum / n).toFixed(0)} s on average, ${worst.toFixed(0)} s at the most`, `${bad.length} bad: ${bad.slice(0, 6).join('; ')} thrown ${thrown.toFixed(1)} gain ${gain.toFixed(2)}`);
  if (LIST) for (const k in slow) console.log(`        ${k.padEnd(7)} ${slow[k]}   thrown ${thrown.toFixed(1)} in ${deep.toFixed(1)}`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
