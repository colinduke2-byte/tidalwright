// Over a shoal the swell stands up and carries her, in fair weather too, and never with a jolt (ocean.js, seaforce.js). Node only:
//   node tests/ship/shoal-node.mjs [root of another copy of the game]      (with a root: only the numbers)
import { register } from 'node:module'; register('./hooks.mjs', import.meta.url);
const R = process.argv[2] || new URL('../../', import.meta.url).pathname; const imp = (f) => import('file://' + R + '/' + f);
const THREE = await import('three'); const { SHARED } = await imp('shared.js'), { createOcean, createBoat } = await imp('ocean.js'), { refitBoatModel } = await imp('ship.js'), { TIERS, tierOf, applyTune } = await imp('shipyard.js');
const RG = await imp('region.js'); const isles = RG.islands ? RG.islands() : null;
let fails = 0; const seen = {};
const h = 1 / 30, wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// a bank 1.9 m under water, 120 m across, shelving gently, at an island's place so that it gets a patch
const I = isles.find((q) => q.r > 100) ; const cx = I.x, cz = I.z;
const ground = (x, z) => { const d = Math.hypot(x - cx, z - cz); return -Math.min(60, 1.9 + Math.max(0, d - 60) / 22); };
for (const id of ['sloop', 'skiff', 'yacht', 'catamaran', 'barque']) for (const wx of [{ windSpeed: 7, wave: 1, chop: 1, gust: 0 }, { windSpeed: 12.6, wave: 2, chop: 1.7, gust: 0 }]) {
  const tier = tierOf(id), scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather(wx); ocean.setRogue(null); ocean.force.hush = true; ocean.force.slack = 0;   // (the bank alone, at slack water: this one course only grazes its edge, 125 m off, and the yacht's figure on it swings with a metre or two)
  const wd = ocean.windAt(0).dir, ux = Math.sin(wd), uz = Math.cos(wd);
  const boat = createBoat(scene, ocean, { groundAt: ground, spawn: { x: cx - ux * 260, z: cz - uz * 260, heading: wd + 0.5 } }); if (tier) refitBoatModel(boat.debug.model, ocean.look, { tier }); applyTune(boat, tier, {}); boat.tune.probes = []; boat.autoTrim = true;
  ocean.field.update(boat.position, true); const st = boat.debug.st; let t = 0, vx = 0, vo = 0, no = 0, pmax = 0, rmax = 0, ho = 0, amax = 0, v0 = 0, surf = 0, sr = 0, hh = []; const o = { r: 0 };
  for (let n = 0; n < 110 / h; n++) { t += h; SHARED.time.value = t; ocean.update(t, boat.position); const e = wrap(boat.heading - (wd + 0.5)); boat.update(h, t, { rudder: clamp(-3 * e - 1.5 * boat.yawRate, -1, 1), trim: 0, crewed: true });
    if (t < 8) { v0 = boat.speed; continue; } const d = Math.hypot(boat.position.x - cx, boat.position.z - cz), a = (boat.speed - v0) / h; v0 = boat.speed; o.r = 0; ocean.force.surfAt(boat.position.x, boat.position.z, t, o); sr = Math.max(sr, o.r || 0);
    if (d > 130) { vo += boat.speed; no++; } else { vx = Math.max(vx, boat.speed); amax = Math.max(amax, Math.abs(a)); pmax = Math.max(pmax, Math.abs(st.pitch)); rmax = Math.max(rmax, Math.abs(st.roll)); surf = Math.max(surf, st.surf); hh.push(st.heave); } }
  const good = amax < 1.3 && pmax * 57.3 < 14 && rmax * 57.3 < 16 && vx < 2.2 * vo / no; if (!good) fails++; if (wx.wave === 1) seen[id] = surf;
  console.log(good ? 'PASS ' : 'FAIL ', `sea ${wx.wave}`, id.padEnd(10), 'open', (vo / no).toFixed(2), 'top on the bank', vx.toFixed(2), 'pitch', (pmax * 57.3).toFixed(1), 'roll', (rmax * 57.3).toFixed(1), 'accel', amax.toFixed(2), 'surfing', surf.toFixed(2), 'break', sr.toFixed(2), 'heave', (Math.max(...hh) - Math.min(...hh)).toFixed(2));
}
// The tidal stream does not take her surfing away: the yacht over the bank on seven courses, at slack water and with a full stream along with her and against her
if (!process.argv[2]) {
  const run = (k, miss) => {   // k: 0 slack, 1 fair, -1 foul (the flood sets along her course here)
    const scene = new THREE.Scene(), ocean = createOcean(scene), F = ocean.force; ocean.setWeather({ windSpeed: 7, wave: 1, chop: 1, gust: 0 }); ocean.setRogue(null); if (k === 0) { F.hush = true; F.slack = 0; } F.tide = () => 0.25 * k;
    const hd = ocean.windAt(0).dir + 0.5, hx = Math.sin(hd), hz = Math.cos(hd), boat = createBoat(scene, ocean, { groundAt: ground, spawn: { x: cx - hx * 215 + hz * miss, z: cz - hz * 215 - hx * miss, heading: hd } });
    refitBoatModel(boat.debug.model, ocean.look, { tier: tierOf('yacht') }); applyTune(boat, tierOf('yacht'), {}); boat.tune.probes = []; boat.autoTrim = true; ocean.field.update(boat.position, true);
    let t = 0, s = 0, v = 0, g = 0, a = 0, n = 0; for (let i = 0; i < 75 / h; i++) { t += h; SHARED.time.value = t; ocean.update(t, boat.position); const e = wrap(boat.heading - hd), x0 = boat.position.x, z0 = boat.position.z; boat.update(h, t, { rudder: clamp(-3 * e - 1.5 * boat.yawRate, -1, 1), trim: 0, crewed: true });
      if (t < 8 || Math.hypot(boat.position.x - cx, boat.position.z - cz) > 130) continue; const w = F.streamNow(x0, z0); s = Math.max(s, boat.debug.st.surf); v += boat.speed; g += Math.hypot(boat.position.x - x0, boat.position.z - z0) / h; a += w.x * hx + w.z * hz; n++; }
    return [s, v / n, g / n, a / n]; };
  const M = [-110, -70, -35, 0, 35, 70, 110], R = [0, 1, -1].map((k) => { const r = M.map((m) => run(k, m)); return [0, 1, 2, 3].map((i) => r.reduce((q, o) => q + o[i], 0) / M.length); }), [S0, S1, S2] = R;
  const c = S1[0] > 0.8 * S0[0] && S2[0] > 0.8 * S0[0] && Math.abs(S1[1] / S0[1] - 1) < 0.03 && Math.abs(S2[1] / S0[1] - 1) < 0.03 && S1[2] > S0[2] + 0.05 && S2[2] < S0[2] - 0.05 && S1[3] > 0.15 && S2[3] < -0.15; if (!c) fails++;
  console.log(c ? 'PASS ' : 'FAIL ', 'the yacht surfs as well in a stream as at slack; it carries her over the ground or holds her back', ['slack', 'fair', 'foul'].map((q, i) => `${q}: surfing ${R[i][0].toFixed(2)}, ${R[i][1].toFixed(2)} m/s through the water, ${R[i][2].toFixed(2)} over the ground`).join('; '));
}
if (!process.argv[2]) { const c = seen.yacht > 0.3 && seen.skiff > 0.02 && seen.barque === 0; if (!c) fails++; console.log(c ? 'PASS ' : 'FAIL ', 'in fair weather the light boats feel the shoal carry them, the barque does not', JSON.stringify(seen)); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); }
process.exit(!process.argv[2] && fails ? 1 : 0);
