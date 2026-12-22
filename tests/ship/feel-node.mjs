// Each boat's own feel (heel.js FEEL_TABLE, read by ocean.js) and how the other boats ride (boatride.js). Node only, about a minute:
//   node --import ./tests/zone/on-index.mjs tests/ship/feel-node.mjs
// The numbers of every boat side by side: node tests/ship/feel-bench.mjs
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel } = await import('../../ship.js');
const { TIERS, tierOf, applyTune, createSailPlan } = await import('../../shipyard.js');
const { FEEL_TABLE, heelTune, drawnHeel } = await import('../../heel.js');
const { createRide } = await import('../../boatride.js');
let fails = 0; const ok = (c, n, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${w}`); };
const h = 1 / 30, DEG = 180 / Math.PI, TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const f = (x, n = 2) => x.toFixed(n);
ok(TIERS.every((T) => FEEL_TABLE[T.id] && FEEL_TABLE[T.id].length === FEEL_TABLE.sloop.length), 'every boat has her row');
{ const T = heelTune('sloop'); ok(T.fit === 0 && T.heaveK === 1 && T.pitchK === 1 && T.rollK === 1 && T.calmK === 0 && T.leadK === 1 && T.skid === 0 && T.gripe === 0 && T.quarter === 0 && T.surfK === 1 && T.broachK === 0 && T.dig === 0 && T.ama === 0 && T.wayK === 1 && T.plane === 0, 'the sloop\'s row changes nothing'); }
{ const T = heelTune('outrigger'); ok(Math.abs(drawnHeel(-0.2, T)) < 0.6 * drawnHeel(0.2, T), 'the outrigger is stiffer with her float to leeward'); }

function rig(id, wx, set = {}) {
  const tier = tierOf(id), scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ gust: 0, ...wx }); ocean.setRogue(null);
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } }); if (tier) refitBoatModel(boat.debug.model, ocean.look, { tier });
  applyTune(boat, tier, {}); Object.assign(boat.tune, set); const plan = createSailPlan(boat, tier); if (plan) { plan.auto = true; plan.followReef?.(0); } boat.autoTrim = true;
  let t = 0; const wd = ocean.windAt(0).dir;
  return { boat, ocean, wd, st: boat.debug.st, step(input) { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.update(h, t, { trim: 0, crewed: true, ...input }); return t; } };
}
const hold = (W, twa, k = 3) => ({ rudder: clamp(k * wrap(W.boat.twa - twa) - 1.5 * W.boat.yawRate, -1, 1) });
const BREEZE = { windSpeed: 12.6, wave: 2, chop: 1.7 };

{ // weight: with her sails coming down a ship carries her way, a dinghy stops
  const run = (id) => { const W = rig(id, { windSpeed: 7, wave: 0.2, chop: 1 }); W.boat.heading = W.wd + Math.PI - Math.PI / 2; for (let n = 0; n < 60 / h; n++) W.step(hold(W, Math.PI / 2)); const v0 = W.boat.speed; let s = 0; while (W.boat.speed > v0 / 4 && s < 200) { W.step({ crewed: false, rudder: 0 }); s += h; } return s; };
  const d = run('dinghy'), s = run('schooner'), q = run('barque'); ok(d < s && s < q && q > 2.5 * d, 'a heavy ship carries her way', `from full to a quarter: dinghy ${f(d, 1)} s, schooner ${f(s, 1)} s, barque ${f(q, 1)} s`); }
{ // the yacht's broach: down a big quartering sea under full sail she swings up toward the wind; helm holds her, less sail tames her
  const run = (set, helm = true) => { const W = rig('yacht', { windSpeed: 14, wave: 2.6, chop: 2 }, set), twa = 140 / DEG; W.boat.heading = W.wd + Math.PI - twa; let up = 0, out = 0, sw = 0, n0 = 0; for (let n = 0; n < 150 / h; n++) { W.step(hold(W, twa, helm ? 1.6 : 0)); if (n < 30 / h) continue; n0++; const e = wrap(Math.abs(W.boat.twa) - twa) * DEG; up = Math.min(up, e); out += Math.abs(e); sw = Math.max(sw, W.st.swing); } return { up: -up, out: out / n0, sw }; };
  const a = run({}), b = run({ broachK: 0, quarter: 0 }); ok(a.sw > 0.3 && a.up > b.up + 2 && a.up < 45 && a.out < 15, 'the yacht wants to round up on a big quartering sea, and the helm holds her', `swings up ${f(a.up, 0)} deg at worst (${f(b.up, 0)} without), ${f(a.out, 1)} deg off course on average`); }
{ // the outrigger's bow (the catamaran had this once; she sails as in version 69 again, tests/ship/cat-same-node.mjs)
  const run = (dig) => { const W = rig('outrigger', BREEZE, { dig }), twa = 125 / DEG; W.boat.heading = W.wd + Math.PI - twa; let d = 0, v = 0, low = 0, n0 = 0; for (let n = 0; n < 120 / h; n++) { W.step(hold(W, twa)); if (n < 30 / h) continue; n0++; d = Math.max(d, W.st.dig); v += W.boat.speed; low = Math.min(low, W.st.pitch * DEG); } return { d, v: v / n0, low }; };
  const a = run(heelTune('outrigger').dig), b = run(0); ok(a.d > 0.15 && a.v > b.v * 0.9 && a.v <= b.v && a.low > -8, 'the outrigger\'s bow digs now and then, and checks her without stopping her', `up to ${f(a.d)}, ${f(a.v)} m/s against ${f(b.v)}, bows down ${f(-a.low, 1)} deg at most`); }
{ // no boat rolls more than she did with the sloop's ride (the sway is gentle on purpose)
  const neutral = Object.fromEntries(Object.entries(heelTune('sloop')).filter(([k]) => /K$|^fit$|^skid$|^gripe$|^quarter$|^dig$|^ama$/.test(k))), out = [];
  for (const T of TIERS) { if (T.id === 'sloop') continue; const R = [null, neutral].map((set) => { const W = rig(T.id, { windSpeed: 9.5, wave: 1.4, chop: 1.3 }, set || {}); W.boat.heading = W.wd + Math.PI - Math.PI / 2; let s = 0, m = 0, k = 0; const A = []; for (let n = 0; n < 75 / h; n++) { W.step(hold(W, Math.PI / 2)); if (n > 15 / h) { A.push(W.st.roll); m += W.st.roll; } } m /= A.length; for (const r of A) s += (r - m) ** 2; return Math.sqrt(s / A.length) * DEG; }); out.push([T.id, ...R]); }
  ok(out.every(([, a, b]) => a < b * 1.12 + 0.1), 'no boat sways more in a breeze than on the sloop\'s ride', out.map(([id, a, b]) => `${id} ${f(a, 1)}/${f(b, 1)}`).join(', ')); }
{ // boatride.js: the same ride at any frame rate; a big hull moves less than a small one; straight on the water after a gap
  const sea = { heightAt: (x, z, t) => 0.6 * Math.sin(0.12 * x - 1.1 * t) + 0.2 * Math.sin(0.4 * z + 1.9 * t) }, run = (id, half, dt) => { const R = createRide(id, half, 1.4); let m = 0, y = 0; for (let n = 1; n <= 60 / dt; n++) { R.step(dt, sea, n * dt, n * dt * 3, 0, 1, 0.05); if (n * dt > 20) m = Math.max(m, Math.abs(R.pitch)); } return [m, R.y, R.roll]; };
  const a = run('classic', 9, 1 / 144), b = run('classic', 9, 1 / 30), c = run('outrigger', 3.7, 1 / 60); ok(Math.abs(a[1] - b[1]) < 0.06 && Math.abs(a[2] - b[2]) < 0.02, 'the other boats ride alike at 30 and 144 frames a second', `${f(a[1])} ${f(b[1])}`); ok(a[0] < c[0], 'and the big ones pitch less', `${f(a[0] * DEG, 1)} against ${f(c[0] * DEG, 1)} deg`);
  const R = createRide('sloop'); R.step(1 / 60, sea, 5, 0, 0, 0); const y = sea.heightAt(0, 0, 5); ok(Math.abs(R.y - y) < 0.3, 'she starts on the water, not falling onto it'); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
