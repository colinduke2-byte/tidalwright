// How the boats turn (heel.js HELM_TABLE) and what their wakes do to whoever crosses them (seaforce.js createTrack). Node only, about two minutes:
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/ship/turn-node.mjs
// The numbers of every boat: turn-bench.mjs, ownwake-bench.mjs.
import { make } from './feel-bench.mjs';
import { sail } from './ownwake-bench.mjs';
const THREE = await import('three'), { HELM_TABLE } = await import('../../heel.js'), { TIERS, tierOf, applyTune } = await import('../../shipyard.js'), { createTrack } = await import('../../seaforce.js'), { LONG_WAKE, createLongWake, createOcean } = await import('../../ocean.js');
let fails = 0; const ok = (c, n, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${w}`); }, h = 1 / 60, D = Math.PI / 180, f = (x, n = 1) => x.toFixed(n);
ok(TIERS.every((T) => HELM_TABLE[T.id] && HELM_TABLE[T.id].length === HELM_TABLE.sloop.length), 'every boat has her row');
{ const c = HELM_TABLE.catamaran; ok(c[0] === 1 && c[1] === 1 && c[2] === 1 && c[3] === 0.12 && c[4] === 0 && c[5] === -0.02, 'the catamaran keeps the helm of version 69 (tests/ship/cat-same-node.mjs)'); }
const half = (id, up = {}) => { const S = make(tierOf(id), 7, 0.1, 90); applyTune(S.boat, tierOf(id), up); S.hold(90, 60); const v0 = S.boat.speed, h0 = S.boat.heading, t0 = S.t, y = []; while (Math.abs(S.boat.heading - h0) < Math.PI && S.t - t0 < 90) { S.step(1); y.push(Math.abs(S.boat.yawRate)); }
  const t = S.t - t0, m = Math.max(...y), r = { t, rate: m / D, in: (y.findIndex((x) => x > 0.63 * m) + 1) * h, loss: 1 - S.boat.speed / v0 }, h1 = S.boat.heading; for (let n = 0; n < 300; n++) S.step(0); r.on = Math.abs(S.boat.heading - h1) / D; return r; };
{ const y = half('yacht'), s = half('sloop'), b = half('brig'), d = half('dinghy'), y3 = half('yacht', { rudder: 3 }), say = (n, r) => `${n} ${f(r.t)} s, ${f(r.rate, 0)} deg/s after ${f(r.in, 2)} s, ${f(100 * r.loss, 0)} % slower, swings on ${f(r.on, 0)} deg`;
  ok(y.t > 5.8 && y.t < 7.8 && s.t > 6 && s.t < 8 && b.t > 14 && b.t < 19 && d.t > 3.5 && d.t < 5, 'a half turn takes what her size asks', [say('yacht', y), say('sloop', s), say('brig', b), say('dinghy', d)].join('; '));
  ok(d.in < y.in && y.in < b.in && b.in > 1 && [y, s, b, d].every((r) => r.on > 6 && r.on < 25 && r.loss > 0.25), 'the turn builds and dies away, slowest in the heavy hull, and costs way');
  ok(y3.t < 0.85 * y.t && y3.in < y.in, 'the best rudder is felt', `${f(y3.t)} s against ${f(y.t)}`); }
{ const a = sail(tierOf('yacht'), 'straight'), b = sail(tierOf('yacht'), 'back'), T = b.S.boat.tune; ok(a.amp === 0 && a.lost === 0, 'on a straight course she never feels her own wake');
  ok(b.roll > 1 && b.roll <= T.ownRoll && b.pitch > 0.5 && b.pitch <= T.ownPitch && b.heave < 100 * T.ownHeave && b.lost > 0.005 && b.lost <= T.ownLoss + 1e-9, 'crossing the way she came she rolls, pitches and loses a little way, within her limits', `roll ${f(b.roll)}, pitch ${f(b.pitch)} deg, heave ${f(b.heave)} cm, ${f(100 * b.lost)} % of her way`);
  ok(b.jolt < 1.5, 'without a jolt', `roll speed changes by at most ${f(b.jolt, 2)} deg/s in a step`); }
{ // the felt wake lies where the drawn one is: the same bend sailed into both
  const scene = new THREE.Scene(), ocean = createOcean(scene), L = createLongWake(scene, ocean), K = createTrack(LONG_WAKE); let x = 0, z = 0, hd = 0, t = 0; const v = 5, len = 12;
  for (let n = 0; n < 20 * 60; n++) { t += h; if (n > 480) hd += 0.12 * h; x += Math.sin(hd) * v * h; z += Math.cos(hd) * v * h; L.update(t, x, z, Math.cos(hd), -Math.sin(hd), v, 1, 1); K.lay(t, x, z, Math.sin(hd), Math.cos(hd), v, len); }
  ok(K.n === L.samples, 'as many samples as the drawn wake', `${K.n} ${L.samples}`); const P = L.mesh.geometry.attributes.position.array, A = L.mesh.geometry.attributes.aData.array; let worst = 0, seen = 0, out = 0;
  for (let i = 8; i < L.samples - 2; i++) for (const s of [0, 2]) { const o = i * 9, ex = P[o + s * 3] - P[o + 3], ez = P[o + s * 3 + 2] - P[o + 5], hw = Math.hypot(ex, ez), wd = 0.55 + 0.035 * hw, want = hw - 1.4 * wd; if (hw < 5) continue; let best = 0, at = 0; for (let w = hw * 0.55; w < hw * 1.2; w += 0.05) { const y = K.at(P[o + 3] + ex / hw * w, P[o + 5] + ez / hw * w, t); if (y > best) { best = y; at = w; } if (w > hw * 1.001 && y !== 0 && i < 20) out++; } if (A[i * 12 + 1] < 0.4) { seen++; worst = Math.max(worst, Math.abs(at - want)); } }
  ok(seen > 20 && worst < 0.5, 'the felt crest lies on the drawn one, round a bend too', `${seen} places, at most ${f(worst, 2)} m off`);
  const y0 = K.at(x - 8, z - 30, t); K.shift(1000, -500); ok(Math.abs(K.at(x - 1008, z + 470, t) - y0) < 1e-9, 'it moves with the origin'); K.lay(t + 60, x - 1000, z + 500, 0, 1, v, len); ok(K.n < 2, 'and is forgotten once it is old'); }
{ // another boat's wake follows the way she came, not her heading
  const scene = new THREE.Scene(), ocean = createOcean(scene), O = new THREE.Object3D(), H = ocean.hulls.add({ object: O }), g = 0.12; H.speed = 6; let hd = 0, x = 0, z = 0, t = 0; const was = [];
  for (let n = 0; n < 14 * 60; n++) { t += h; if (n > 420) hd += g * h; x += Math.sin(hd) * 6 * h; z += Math.cos(hd) * 6 * h; O.position.set(x, 0, z); O.rotation.y = hd; O.updateMatrixWorld(); ocean.hulls.sync(t, new THREE.Vector3(x, 0, z)); if (n % 60 === 0) was.push([x, z]); }
  let on = 0; for (let e = -14; e <= 14; e += 0.5) { const q = was[8]; on = Math.max(on, Math.abs(ocean.force.wakeAt(q[0] + e, q[1], t))); }
  ok(on > 0.03, 'another boat\'s wake lies along the way she came', `${f(on * 100)} cm there`); ok(ocean.force.wakeAt(was[8][0] + 4, was[8][1], t, O) === 0, 'and she does not feel it as another boat\'s herself'); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
