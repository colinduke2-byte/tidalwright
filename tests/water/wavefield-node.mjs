// The waves near land (wavefield.js): the sea that is drawn and the sea that boats, swimmers and floats feel are the same
// numbers; a lee is calm, swell shortens as it shoals and breaks before it stands higher than its water; the open sea is
// exactly what it was; the moving origin changes nothing; an island that moves or is added takes its lee with it.
//   node --import ./tests/zone/on-index.mjs tests/water/wavefield-node.mjs
import * as THREE from 'three';
const { createOcean } = await import('../../ocean.js');
const { FIELD, waveNumber, createWaveField, broke, hills, FIELD_WAVES, WAVEFIELD_GLSL } = await import('../../wavefield.js');
const { FORCE, wakeWave } = await import('../../seaforce.js');
const { ORIGIN, shift } = await import('../../origin.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== '' ? '  ' + info : '')); if (!cond) fails++; };

// A round island with a beach shelving at 1 in 25, and a bank just awash beside it, set in 60 m of water. Global metres.
const isles = [{ id: 'round', x: 0, z: 0, r: 260 }];
const ground = (gx, gz) => { let g = -60; for (const I of isles) { const d = Math.hypot(gx - I.x, gz - I.z); g = Math.max(g, (I.r - d) / 25); } return Math.min(g, 20); };
const world = { groundAt: (x, z) => ground(x + ORIGIN.x, z + ORIGIN.z) };
const WAVES = [[58, .05, .34], [37, -.26, .22], [21, .32, .14], [12, -.12, .085], [6.5, .55, .045], [150, .18, .9], [96, -.4, .55], [70, .62, .35]].map(([L, a]) => ({ k: 2 * Math.PI / L, dx: Math.cos(0.8 + a), dz: Math.sin(0.8 + a) }));
const local = () => isles.map((I) => ({ id: I.id, x: I.x - ORIGIN.x, z: I.z - ORIGIN.z, r: I.r }));

// ── wave numbers ──
{ let e = 0; for (const k0 of [0.04, 0.108, 0.3]) for (const h of [0.4, 1, 3, 8, 20, 50]) { const k = waveNumber(k0, h); e = Math.max(e, Math.abs(k * Math.tanh(k * h) / k0 - 1)); } ok('wave numbers obey the dispersion relation', e < 0.002, e.toExponential(1)); }

// ── the field on its own ──
const F = createWaveField({ waves: WAVES, islands: local }); F.attach(world); const at0 = { x: 0, z: 0 };
F.update(at0, true);
const dir = 0.8, along = (d, off = 0) => [Math.cos(dir) * d - Math.sin(dir) * off, Math.sin(dir) * d + Math.cos(dir) * off];
const strength = (d, off) => { const s = F.at(...along(d, off)); return s[3]; };
ok('open sea upwave keeps its strength', Math.abs(strength(-900) - 1) < 0.05, strength(-900).toFixed(3));
ok('the lee close behind the island is calm', strength(420) < 0.45, strength(420).toFixed(2));
ok('and fills in again farther down', strength(1000) > strength(420) + 0.1, strength(1000).toFixed(2));
{ let bad = 0, hi = 0; for (let x = -1500; x <= 1500; x += 7) for (let z = -1500; z <= 1500; z += 7) { const s = F.at(x, z); for (let c = 0; c < 10; c++) if (!Number.isFinite(s[c])) bad++; hi = Math.max(hi, s[3]); } ok('every number in the field is finite and no wave stands above its shoaling limit', bad === 0 && hi <= FIELD.shoalMax + 1e-6, `highest ${hi.toFixed(2)}`); }
{ // the lead climbs toward the beach: crests closer together in shallow water
  const d1 = 330, d2 = 306, a = F.at(...along(-d1)), pa = a[0], pb = F.at(...along(-d2))[0], k = WAVES[0].k * Math.cos(0.05) + (pb - pa) / (d1 - d2);
  const want = waveNumber(WAVES[0].k, (318 - 260) / 25);
  ok('swell shortens as it shoals', k > WAVES[0].k * 1.8 && Math.abs(k / want - 1) < 0.35, `${(2 * Math.PI / WAVES[0].k).toFixed(0)} m at sea, ${(2 * Math.PI / k).toFixed(0)} m in 2.3 m of water (theory ${(2 * Math.PI / want).toFixed(0)})`);
}
{ // the crests turn to meet the shore: 60 degrees round from the upwave side the wave runs in more squarely than at sea
  const t = dir + Math.PI + 1.0, r = 320, x = Math.cos(t) * r, z = Math.sin(t) * r, e = 10, g = (a, b) => F.at(a, b)[0];
  const kx = WAVES[0].k * WAVES[0].dx + (g(x + e, z) - g(x - e, z)) / (2 * e), kz = WAVES[0].k * WAVES[0].dz + (g(x, z + e) - g(x, z - e)) / (2 * e);
  const inward = Math.atan2(-z, -x), dA = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))), sea = dA(dir + 0.05, inward), here = dA(Math.atan2(kz, kx), inward);
  ok('waves bend round to meet the beach', here < sea * 0.65, `${(sea * 57.3).toFixed(0)} degrees off square at sea, ${(here * 57.3).toFixed(0)} at the beach`);
}
ok('no wave stands higher than its water', [0.2, 0.5, 1, 2].every((h) => 1.2 * broke(h, 1.2) <= FIELD.steep * (h + FIELD.wash) + 1e-9), broke(1, 1.2).toFixed(2));

// ── the ocean: what is felt against what is drawn ──
const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 9, wave: 1.0 });
const U = ocean.uniforms, real = ocean.field;   // the ocean's own field reads region.js; give the shader and heightAt the round island instead
for (const k of ['uFldA', 'uFldB', 'uFldC', 'uFldR']) U[k].value = F.uniforms[k].value;
real.near = F.near; real.at = F.at;
const tex = (t, u, v) => { const { width: W, height: H, data: d } = t.image, x = u * W - 0.5, y = v * H - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, o = [0, 0, 0, 0]; for (let c = 0; c < 4; c++) o[c] = (d[(j * W + i) * 4 + c] * (1 - a) + d[(j * W + i + 1) * 4 + c] * a) * (1 - b) + (d[((j + 1) * W + i) * 4 + c] * (1 - a) + d[((j + 1) * W + i + 1) * 4 + c] * a) * b; return o; };
/** WATER_VERT's displace() with twField, in JavaScript: the vertex at undisplaced (x, z) -> where it is drawn. */
function drawn(x, z) {
  const R = U.uFldR.value, S = U.uFldS.value; let A = [0, 0, 0, 1], B = [0, 0, 0, 1], C = [1, 60, 1, 0];
  const u = (x - R.x) * R.z + 0.5, v = (z - R.y) * R.z + 0.5;
  if (R.w >= 0.5 && Math.min(u, v, 1 - u, 1 - v) >= 0.004) { A = tex(U.uFldA.value, u, v); B = tex(U.uFldB.value, u, v); C = tex(U.uFldC.value, u, v); let r = (S * A[3] / (FIELD.steep * (Math.max(C[1], 0) + FIELD.wash))) ** 4; C[2] = 1 / Math.sqrt(Math.sqrt(1 + r)); C[3] = r / (1 + r); }
  const H = A[3] * hills(C[1], A[3]), ph = [A[0], A[1], A[2], 0, 0, B[0], B[1], B[2], 0, 0], am = [A[3], A[3], B[3], C[0], C[0], A[3], A[3], A[3], H, H].map((q) => q * C[2]);
  let px = x, py = 0, pz = z; const t = U.uT.value, n = U.uWaveN?.value ?? 5;
  for (let i = 0; i < n; i++) { const a = U.uWaveA.value[i], b = U.uWaveB.value[i], f = a.z * (a.x * x + a.y * z) - b.x * t + U.uWavePh.value[i] + ph[i]; px += a.x * b.y * Math.cos(f) * am[i]; pz += a.y * b.y * Math.cos(f) * am[i]; py += a.w * Math.sin(f) * am[i]; }
  return [px, py, pz];
}
const check = (what, lim) => { let mx = 0, sum = 0, n = 0; for (let k = 0; k < 6000; k++) { const x = Math.sin(k * 12.9898) * 1300, z = Math.sin(k * 78.233) * 1300; if (ground(x + ORIGIN.x, z + ORIGIN.z) > 0.3) continue; U.uT.value = 40 + k * 0.37; const [px, py, pz] = drawn(x, z), e = Math.abs(ocean.heightAt(px, pz, U.uT.value) - py); mx = Math.max(mx, e); sum += e; n++; } ok(`${what}: the drawn sea and heightAt agree`, sum / n < lim / 6 && mx < lim, `mean ${(1000 * sum / n).toFixed(1)} mm, worst ${(1000 * mx).toFixed(0)} mm of ${n} places`); };
check('fair weather', 0.08);
ocean.setWeather({ windSpeed: 20, wave: 2.2 }); check('storm', 0.35);
{ // the long hills of a full storm: at sea alone, and only once the storm has built
  const top = (x, z) => { let m = 0; for (let i = 0; i < 500; i++) m = Math.max(m, Math.abs(ocean.heightAt(x, z, i * 0.9))); return m; }, sea = [6000, 6000], bank = along(-330), lee = along(420);
  ocean.setWeather({ windSpeed: 14, wave: 2.35 }); ok('no hills in rough weather', U.uWaveN.value === FIELD_WAVES && !ocean.hills);
  ocean.setWeather({ windSpeed: 17.3, wave: 3.25 }); ok('hills in a full storm', U.uWaveN.value === FIELD_WAVES + 2 && ocean.hills); check('full storm', 0.6);
  const A = U.uWaveA.value, keep = [A[8].w, A[9].w], n = U.uWaveN.value; ok('they are higher than anything the storm had, and long', keep[0] + keep[1] > 2.5 && 2 * Math.PI / A[8].z > 120 && 2 * Math.PI / A[9].z > 120);
  ok('nothing of them over a shoal, in a lee or a harbour', hills(14, 1) === 0 && hills(60, 0.35) === 0 && hills(60, 1) === 1);
  const o = top(...sea), b = top(...bank), l = top(...lee); ok('a storm at sea is high, over the shoal and in the lee far lower', o > 5 && b < 0.6 * o && l < 0.4 * o, `${o.toFixed(1)} m at sea, ${b.toFixed(1)} on the shoal, ${l.toFixed(1)} in the lee`);
}
ocean.setWeather({ windSpeed: 9, wave: 1.0 });
{ const src = ocean.mesh?.material ?? null; const vs = src?.vertexShader ?? ''; ok('the water shader has the field in it', !src || (vs.includes('twField(p0)') && vs.includes('twPh(i)') && vs.includes('twAm(i)'))); ok('and the shader breaks waves by the same rule', WAVEFIELD_GLSL.includes(FIELD.steep.toFixed(2)) && WAVEFIELD_GLSL.includes('sqrt(sqrt(1.0 + r))')); }
{ // how much the sea moves: open, in the lee, in the harbour depth
  const rms = (x, z) => { let s = 0; for (let i = 0; i < 400; i++) s += ocean.heightAt(x, z, i * 0.7) ** 2; return Math.sqrt(s / 400); };
  const o = rms(...along(-1000)), l = rms(...along(420)); ok('a boat in the lee lies quiet', l < o * 0.5, `${o.toFixed(3)} m rms at sea, ${l.toFixed(3)} in the lee`);
  const n = ocean.normalAt(...along(-330), 12), h = (x, z) => ocean.heightAt(x, z, 12), [x, z] = along(-330); ok('its slope is the slope of its own surface', Math.abs(-n.x / n.y - (h(x + 0.5, z) - h(x - 0.5, z))) < 0.02 && Math.abs(-n.z / n.y - (h(x, z + 0.5) - h(x, z - 0.5))) < 0.02);
}
{ // what the sea does to things in it (seaforce.js)
  const { force, feelAt } = ocean, [lx, lz] = along(420), [ox, oz] = along(-1100), big = 1e4;
  ok('shelter: a lee and the open sea', force.shelterAt(lx, lz) < 0.5 && force.shelterAt(ox, oz) > 0.9 && force.shelterAt(big, big) === 1, `${force.shelterAt(lx, lz).toFixed(2)}, ${force.shelterAt(ox, oz).toFixed(2)}`);
  const c = force.currentAt(big, big, 50); ok('no current in open water, exactly', c.x === 0 && c.z === 0 && force.surfAt(big, big, 50).k === 0);
  const [bx, bz] = along(-(260 + 8)), inw = [-bx / Math.hypot(bx, bz), -bz / Math.hypot(bx, bz)]; let k = 0, inMax = 0, outMax = 0, net = 0, hi = 0, dot = 0;
  for (let i = 0; i < 600; i++) { const t = i * 0.1, s = force.surfAt(bx, bz, t), v = force.currentAt(bx, bz, t), r = v.x * inw[0] + v.z * inw[1]; k = Math.max(k, s.k); if (s.k > 0) dot = s.x * inw[0] + s.z * inw[1]; inMax = Math.max(inMax, r); outMax = Math.min(outMax, r); net += r / 600; hi = Math.max(hi, Math.hypot(v.x, v.z)); }
  ok('surf breaks at the beach, runs in, draws back', k > 0.3 && dot > 0.8 && inMax > 0.4 && outMax < -0.05 && net > 0 && hi < 2.5, `strength ${k.toFixed(2)}, in ${inMax.toFixed(2)} m/s, out ${outMax.toFixed(2)}, net ${net.toFixed(2)}`);
  const w0 = Math.abs(wakeWave(20, 60, 6, 12)), H = []; for (let d = 3; d < 90; d += 0.25) H.push(Math.abs(wakeWave(d, d * 0.3, 6, 12))); ok('a passing boat\'s wake lies inside its wedge and is low', w0 === 0 && Math.max(...H) > 0.05 && Math.max(...H) <= FORCE.wakeMax, `highest ${Math.max(...H).toFixed(2)} m`);
  const ship = new THREE.Object3D(); ship.position.set(3000, 0, 3000); ship.updateMatrixWorld(); const h = ocean.hulls.add({ object: ship }); h.speed = 6; let d1 = 0, self = 0; for (let i = 0; i < 40; i++) { d1 = Math.max(d1, Math.abs(feelAt(3003 + i * 0.1, 2980, 5) - ocean.heightAt(3003 + i * 0.1, 2980, 5))); self = Math.max(self, Math.abs(feelAt(3003 + i * 0.1, 2980, 5, ship) - ocean.heightAt(3003 + i * 0.1, 2980, 5))); } h.remove();
  ok('it rocks others, never the boat that made it', d1 > 0.03 && self === 0, d1.toFixed(2));
}
{ // far from land: the same sum of waves as ever, bit for bit
  const far = [[6000, 6000], [-9000, 400], [123, -7000]], A = far.map(([x, z]) => ocean.heightAt(x, z, 77.7)), near = real.near; real.near = () => false; const B = far.map(([x, z]) => ocean.heightAt(x, z, 77.7)); real.near = near;
  ok('the open sea is untouched', A.every((v, i) => v === B[i]) && far.every(([x, z]) => !real.near(x, z)));
}
{ // the moving origin
  const P = [along(-330), along(420), along(300, 260)], a = P.map(([x, z]) => Array.from(F.at(x, z))); let e = 0;
  { shift(4096, -4096); F.shift(); P.forEach(([x, z], i) => { const s = F.at(x - ORIGIN.x, z - ORIGIN.z); for (let c = 0; c < 10; c++) e = Math.max(e, Math.abs(s[c] - a[i][c])); }); const R = F.uniforms.uFldR.value; F.update({ x: -ORIGIN.x, z: -ORIGIN.z }); ok('a shift of the origin changes nothing', e < 1e-6 && Math.abs(R.x + 4096) < 200, e); check('after a shift', 0.08); shift(-4096, 4096); F.shift(); }
}
{ // an island added, then moved, with the world running: done a slice a frame
  isles.push({ id: 'new', x: -900, z: 700, r: 150 }); const lee = (I) => F.at(I.x + Math.cos(dir) * 240, I.z + Math.sin(dir) * 240)[3];
  let worst = 0, n = 0; const all = []; const run = () => { n = 0; do { const t = performance.now(); F.update(at0); const d = performance.now() - t; worst = Math.max(worst, d); all.push(d); n++; } while ((F.busy() || n < 40) && n < 6000); };
  run(); ok('a new island gets its lee', lee(isles[1]) < 0.6, `${lee(isles[1]).toFixed(2)} after ${n} frames`);
  isles[1] = { ...isles[1], x: 800, z: -700 }; run();
  ok('an island that moves takes it along', lee(isles[1]) < 0.6 && F.at(-900 + Math.cos(dir) * 240, 700 + Math.sin(dir) * 240)[3] > 0.9, `${lee(isles[1]).toFixed(2)}, ${n} frames`);
  all.sort((a, b) => b - a); console.log(`      slices: longest ${all.slice(0, 6).map((d) => d.toFixed(1)).join(', ')} ms, middle ${all[all.length >> 1].toFixed(2)} (budget ${FIELD.budget}; a busy machine adds to it)`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
