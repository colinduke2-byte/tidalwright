// The wind near land (windfield.js) and a cat's-paw's fan (gusts.js): light behind an island, hard between two, turning to go round what
// stands ahead; exactly the weather's wind out at sea; the boat, the flags and the compass share one wind; the moving origin changes nothing.
//   node --import ./tests/zone/on-index.mjs tests/wx/windfield-node.mjs
import * as THREE from 'three';
const { createOcean } = await import('../../ocean.js'), { createWindField, WINDF, sound, shape } = await import('../../windfield.js'), { createGusts, GUST } = await import('../../gusts.js');
const { ORIGIN, shift } = await import('../../origin.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + i : '')); if (!c) fails++; };
const hill = (x, z, X, Z, R, H) => Math.max(-40, H * (1 - Math.hypot(x - X, z - Z) / R));
const one = (x, z) => hill(x, z, 0, 0, 150, 60), two = (x, z) => Math.max(hill(x, z, -170, 0, 130, 60), hill(x, z, 170, 0, 130, 60));
const at = (g, x, z, dir = 0) => shape(sound(g, x, z), dir, {});
const f2 = (o) => `x${o.k.toFixed(2)} ${(o.turn * 57.3).toFixed(1)} deg`;
{ const o = at(one, 0, 5000); ok('out at sea exactly the weather\'s wind', o.k === 1 && o.turn === 0); }
{ const a = at(one, 0, 180), b = at(one, 0, 420), c = at(one, 0, 900); ok('light behind an island, coming back farther down', a.k < 0.6 && b.k > a.k && b.k < 0.97 && c.k > 0.99, [a, b, c].map(f2).join(', ')); }
{ const a = at(two, 0, 0); ok('squeezed between two shores it blows harder, straight through', a.k > 1.15 && Math.abs(a.turn) < 0.02, f2(a)); }
{ const a = at(one, 180, 0); ok('a little harder round the end of the land', a.k > 1.03 && a.k < 1.2, f2(a)); }
{ const l = at(one, 120, -200), r = at(one, -120, -200); ok('it bends to go round what stands ahead, both ways', l.turn > 0.03 && r.turn < -0.03 && Math.abs(l.turn + r.turn) < 1e-6, f2(l) + ', ' + f2(r)); }
{ let lo = 9, hi = 0, t = 0; for (let i = 0; i < 4000; i++) { const x = (i * 37) % 900 - 450, z = (i * 91) % 900 - 450; if (two(x, z) > -1) continue; const o = at(two, x, z, i); lo = Math.min(lo, o.k); hi = Math.max(hi, o.k); t = Math.max(t, Math.abs(o.turn)); }
  ok('never less than half, never a third more, never turned over 25 degrees', lo >= WINDF.lee * (1 - WINDF.cushion) && hi <= 1.33 && t < 0.44, `${lo.toFixed(2)} to ${hi.toFixed(2)}, ${(t * 57.3).toFixed(0)} deg`); }

// ── sailing through it: smooth, sounded a slice at a time, and the same after the origin has moved ──
const world = { groundAt: (x, z) => one(x + ORIGIN.x, z + ORIGIN.z) };
{ const F = createWindField({ origin: ORIGIN }); let calls = 0; F.attach({ groundAt: (x, z) => { calls++; return world.groundAt(x, z); } });
  F.update(NaN, 60, -500, 0); calls = 0; let most = 0, step = 0, k0 = F.k, lo = 1;
  for (let i = 0; i < 15000; i++) { const c = calls; F.update(1 / 60, 175 + 0.1 * Math.sin(i), -500 + i * 6 / 60, 0.6); most = Math.max(most, calls - c); step = Math.max(step, Math.abs(F.k - k0) * 60); k0 = F.k; lo = Math.min(lo, F.k); }
  ok('sailing by, the wind changes smoothly', step < 0.12 && lo < 0.8, `least x${lo.toFixed(2)}, at most ${(step * 100).toFixed(1)} % a second`); ok('at most 16 looks at the ground a frame', most <= 16, most);
  ok('clear of the land it is exactly the weather\'s again', F.k === 1 && F.turn === 0); }
{ const A = createWindField({ origin: ORIGIN }), v = []; A.attach(world); A.fill(130, 190); v.push(A.at(130, 190, 0.4)); shift(4096, -8192); const B = createWindField({ origin: ORIGIN }); B.attach(world); B.fill(130 - 4096, 190 + 8192); v.push(A.at(130 - 4096, 190 + 8192, 0.4), B.at(130 - 4096, 190 + 8192, 0.4)); shift(-4096, 8192);
  ok('the moving origin changes nothing', v.every((o) => o.k === v[0].k && o.turn === v[0].turn), f2(v[0])); }

// ── the ocean's wind ──
{ const O = createOcean(new THREE.Scene()); O.attachWorld(world); O.setWeather({ windDir: 0, windSpeed: 7, gust: 1 });
  O.update(10, new THREE.Vector3(0, 0, 4000)); const a = { ...O.wind }, s = { ...O.seaWind(10) }; ok('at sea ocean.wind is the weather\'s', a.dir === s.dir && a.speed === s.speed);
  const O2 = createOcean(new THREE.Scene()); O2.attachWorld(world); O2.setWeather({ windDir: 0, windSpeed: 7, gust: 1 }); O2.update(10, new THREE.Vector3(0, 0, 190));
  const b = O2.wind.speed, c = O2.windAt(10).speed; ok('in the lee everybody who reads it has the light wind', b === c && b < 0.7 * O2.seaWind(10).speed, `${b.toFixed(1)} of ${O2.seaWind(10).speed.toFixed(1)} m/s`);
  let lee = 0, sea = 0; for (let t = 10; t < 200; t += 0.5) { O2.update(t, new THREE.Vector3(0, 0, 300)); for (let x = -80; x <= 80; x += 40) lee += O2.gustAt(x, 200, t); O.update(t, new THREE.Vector3(0, 0, 4000)); for (let x = -80; x <= 80; x += 40) sea += O.gustAt(x, 4100, t); }
  ok('few cat\'s-paws in a lee', lee < 0.35 * sea, `${lee.toFixed(1)} against ${sea.toFixed(1)}`); }

// ── a paw fans out ──
{ const G = createGusts(); let most = 0, wrong = 0, n = 0; const t = 40; G.update(t, 0, 7, 1, 0, 0);
  for (let x = -600; x < 600; x += 7) for (let z = -600; z < 600; z += 7) { const g = G.at(x, z, t); if (g === 0) { if (G.turn !== 0) wrong++; continue; } n++; most = Math.max(most, Math.abs(G.turn)); const u = G.turn, e = G.at(x + 3, z, t) - G.at(x - 3, z, t); if (Math.abs(u) > 0.03 && Math.sign(e) === Math.sign(u)) wrong++; }
  ok('the wind in a paw blows away from its middle, at most 11 degrees', n > 500 && most > 0.12 && most < 0.2 && wrong < 0.03 * n, `${(most * 57.3).toFixed(1)} deg, ${wrong} of ${n}`); void GUST; }
{ const F = createWindField(); F.attach({ groundAt: one }); F.fill(100, 100); const u0 = process.hrtime.bigint(); let q = 0; for (let i = 0; i < 20000; i++) q += F.at(100 + i % 7, 100, 0.3).k; const us = Number(process.hrtime.bigint() - u0) / 1000 / 20000; ok('cheap to ask', us < 25 && q > 0, us.toFixed(2) + ' us'); }
process.exit(fails ? 1 : 0);
