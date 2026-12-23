// Soft grounding (grounding.js, ocean.js): no boat is thrown back off the ground, soft ground takes her way off her over a distance and stone at
// once, she can always get off, a small boat stays where she is run up a beach, the same at 30 and 160 steps a second; the catamaran too, each hull for itself.
//   node --import ./tests/zone/on-index.mjs tests/ship/grounding-node.mjs
import * as THREE from 'three';
const R = new URL('../../', import.meta.url).href, imp = (f) => import(R + f);
const { SHARED } = await imp('shared.js'), { createOcean, createBoat } = await imp('ocean.js'), { TIERS, applyTune } = await imp('shipyard.js'), { BOTTOM, bottomOf, SMALL } = await imp('grounding.js'), { RIG } = await imp('ship.js');
let bad = 0; const ok = (n, c, i = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}  ${i}`); };
ok('flat ground is sand, steep ground stone, what the map says comes first', bottomOf((x) => x * 0.1, 0, 0) === BOTTOM.sand && bottomOf((x) => x * 0.8, 0, 0) === BOTTOM.rock && bottomOf((x) => x * 0.1, 0, 0, 'mud') === BOTTOM.mud);
const SHORE = { sand: (x, z) => Math.min(3, -6 + (z - 30) / 12), rock: (x, z) => Math.min(3, -6 + (z - 30) / 1.2) };
function make(tier, shore, kind = '') { const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 3, wave: 0.1 }); const back = Math.max(0, (RIG[tier].bow || 4) - 4), boat = createBoat(scene, ocean, { groundAt: SHORE[shore], bottomAt: () => kind, spawn: { x: 0, z: -back, heading: 0 } }); applyTune(boat, tier, {}); boat.position.set(0, 0, -back); boat.heading = 0; return { ocean, boat }; }
function runIn(tier, shore, v, hz = 30, kind = '') {
  const { ocean, boat } = make(tier, shore, kind), dt = 1 / hz; let t = 0, n = 0, z0 = null, low = 0, most = -1e9, bump = 0;
  while (t < 90) { t += dt; SHARED.time.value = t; ocean.update(t, boat.position); if (z0 === null) { boat.heading = 0; boat.speed = v; } boat.update(dt, t, { rudder: 0, trim: 0, crewed: false });
    if (z0 === null && boat.debug.st.aground > 0) z0 = boat.position.z; if (z0 !== null) { n++; low = Math.min(low, boat.speed); most = Math.max(most, boat.position.z); if (n > 10 * hz) break; } }
  return { boat, ocean, z0, low, ran: most - z0, end: boat.position.z - z0, t };
}
for (let k = 0; k < TIERS.length; k++) {
  const T = TIERS[k], { boat } = make(k, 'sand');
  const a = runIn(k, 'sand', 3), b = runIn(k, 'rock', 3), small = boat.tune.ground <= SMALL;
  ok(`${T.name}: sand takes her way off, no throw back`, a.z0 !== null && a.low > -0.12 && a.ran > 0.3 && a.ran < 7, `runs on ${a.ran.toFixed(2)} m, back at most ${(-a.low).toFixed(2)} m/s`);
  ok(`${T.name}: stone stops her short, a small rebound`, b.z0 !== null && b.ran < 0.3 && b.low > -0.15 * 3.1, `runs on ${b.ran.toFixed(2)} m, back ${(-b.low).toFixed(2)} m/s`);
  if (small) ok(`${T.name}: lies on the beach where she was run up`, a.boat.debug.st.lies && a.end > 0.3, `${a.end.toFixed(2)} m up`);
  // off again: the helm over, and she comes clear without oars
  let t = a.t, off = 0; for (let i = 0; i < 30 * 40 && !off; i++) { t += 1 / 30; SHARED.time.value = t; a.ocean.update(t, a.boat.position); a.boat.update(1 / 30, t, { rudder: 1, trim: 0, crewed: true }); if (!(a.boat.debug.st.aground > 0)) off = i / 30; }
  ok(`${T.name}: gets off with the helm over`, off > 0 && off < 25, `${off.toFixed(1)} s`);
}
{ const a = runIn(0, 'sand', 3, 30), b = runIn(0, 'sand', 3, 160), m = runIn(0, 'sand', 3, 30, "mud"), s = runIn(0, "sand", 3, 30), f = runIn(0, "sand", 1.5, 30); ok('the same at 30 and 160 steps a second', Math.abs(a.ran - b.ran) < 0.25, `${a.ran.toFixed(2)} and ${b.ran.toFixed(2)} m`); ok('mud and sand differ', Math.abs(m.ran - s.ran) > 0.05, `${m.ran.toFixed(2)} and ${s.ran.toFixed(2)} m`); ok('faster runs further on', f.ran > 0 && s.ran > f.ran + 0.3, `${s.ran.toFixed(2)} and ${f.ran.toFixed(2)} m`); }
{ const k = TIERS.findIndex((T, i) => make(i, 'sand').boat.tune.twin), { sound } = await imp('grounding.js'), TU = make(k, 'sand').boat.tune, o = {}; sound(o, (x) => (x > 1 ? 0 : -9), 0.5, TU, 0, 0, 0, 1, 2); ok('the catamaran: each hull touches for itself', o.over > 0 && o.side === 1, JSON.stringify(o)); }
// every hull must get clear within half a minute with the helm alone, no oars: run into a wall of roots at a creek's mouth, up a bank, or lying over
// the lip of one with a third of her length on it (S is held; the wind is astern and sets her on)
const LIP = (x, z) => (z > 30 ? -0.2 : -6);
for (let k = 0; k < TIERS.length; k++) {
  const res = []; for (const [name, shore, lay] of [['roots', LIP, 0], ['bank', SHORE.sand, 0], ['over the lip', LIP, 1]]) {
    const scene = new THREE.Scene(), oc = createOcean(scene); oc.setWeather({ windSpeed: 7, wave: 0.1 }); oc.setWind?.(0, 7); oc.wind.dir = 0;
    const L = RIG[k].bow || 4, b = createBoat(scene, oc, { groundAt: shore, spawn: { x: 0, z: 0, heading: 0 } }); applyTune(b, k, {}); b.position.set(0, 0, lay ? 30 - L * 0.67 : 30 - L - 6); b.heading = 0; b.speed = lay ? 0 : 2; let t = 0; const st = b.debug.st, step = (inp) => { t += 1 / 30; SHARED.time.value = t; oc.update(t, b.position); b.update(1 / 30, t, { rudder: 0, trim: 0, crewed: true, ...inp }); };
    if (!lay) for (let i = 0; i < 30 * 40 && !(st.aground > 0); i++) { b.heading = 0; if (b.speed < 1) b.speed = 1; step({}); } const x0 = b.position.x, z0 = b.position.z, touched = st.metT > 0 || lay; let off = 0; for (let i = 0; i < 30 * 45 && !off; i++) { step({ trim: -1 }); if (Math.hypot(b.position.x - x0, b.position.z - z0) > 4 && !(st.aground > 0)) off = (i + 1) / 30; }
    res.push([name, touched ? off : -1]); }
  ok(`${TIERS[k].name}: gets clear with S alone`, res.every(([, q]) => q > 0 && q < 30), res.map(([n, q]) => `${n} ${q < 0 ? 'NEVER TOUCHED' : q ? q.toFixed(0) + ' s' : 'NOT IN 45 s'}`).join(', '));
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
