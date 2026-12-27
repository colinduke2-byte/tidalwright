// The ash over Emberpeak (islands-extra/emberpeak.js) and the chimney smoke of Ravenhithe (chimneysmoke.js stackSmoke, regions/north/lights.js).
//   node --import ./tests/zone/on-index.mjs tests/nights/smoke-node.mjs      Node only, a few seconds. Prints PASS / FAIL lines.
import * as THREE from 'three';
const { makeEruptionFX, LAKE } = await import('../../islands-extra/emberpeak.js'), { stackSmoke, fireAt } = await import('../../chimneysmoke.js'), { ISLANDS } = await import('../../atlas.js'), { SHARED } = await import('../../shared.js');
let fails = 0; const ok = (c, m, v) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}${v !== undefined ? ' : ' + JSON.stringify(v) : ''}`); if (!c) fails++; };
const E = ISLANDS.find((I) => I.id === 'volcano'), scene = new THREE.Scene(), fx = makeEruptionFX(scene), U = fx.ash.material.uniforms;
const wind = (dir, speed) => ({ x: Math.sin(dir) * 0.6, z: Math.cos(dir) * 0.6, speed }), ground = () => 20;
const run = (view, k, w, s = 3, g = ground) => { const d = Math.hypot(view.x - E.x, view.z - E.z); for (let t = 0; t < s; t += 1 / 30) fx.update(1 / 30, 100 + t, k, view, d, w, g); };
const at = (dx, dz, y = 30) => new THREE.Vector3(E.x + dx, y, E.z + dz);
// ── the plume
let worst = 1; for (let dir = 0; dir < 6.3; dir += 0.7) { run(at(1200, 0), 0, wind(dir, 7), 0.1); const p = U.uWind.value; worst = Math.min(worst, (p.x * Math.sin(dir) + p.y * Math.cos(dir)) / p.length()); }
ok(worst > 0.999, 'the ash leans the way the wind blows', worst);
const lean = (v) => { run(at(1200, 0), 0, wind(1, v), 0.1); return U.uWind.value.length() * U.uRise.value; }; ok(lean(12) > lean(2) * 1.8, 'and further in a strong wind', [Math.round(lean(2)), Math.round(lean(12))]);
run(at(1200, 0), 0, wind(1, 6), 0.1); const day = { rise: U.uRise.value, w: U.uSize.value.y, a: U.uA.value }, c = U.uCol.value; run(at(1200, 0), 1, wind(1, 6), 0.1);
ok(U.uRise.value > day.rise * 2 && U.uSize.value.y > day.w * 2 && U.uA.value > day.a, 'an eruption night sends up far more'); ok(day.rise < 160 && day.w < 90 && day.a < 0.3, 'an ordinary day a thin thread', day);
ok(Math.max(c.r, c.g, c.b) < 0.12, 'it is dark, never a white cloud', c.toArray().map((v) => +v.toFixed(3))); ok(Math.abs(fx.ash.position.y - LAKE.y) < 10 && fx.ash.isPoints, 'one draw, out of the crater');
// ── the flakes
const flakes = (view, k = 0, g = ground) => { run(view, k, wind(0, 6), 3, g); return fx.fall.visible ? fx.fall.geometry.drawRange.count * fx.fall.material.opacity : 0; };
const lee = flakes(at(0, 250)), luv = flakes(at(0, -250)); ok(lee > 0 && luv > 0 && lee > luv * 1.3, 'a few flakes drift on the island, more to leeward', [lee, luv].map(Math.round)); ok(flakes(at(0, 250), 1) > lee * 4, 'many on an eruption night');
ok(flakes(at(900, 0)) === 0, 'none at sea on an ordinary day'); ok(flakes(at(0, 250, -4)) === 0 && flakes(at(0, 250, 8)) === 0, 'none under water or in a cave');
run(at(0, 250), 1, wind(0, 6), 2); { const P = fx.fall.geometry.attributes.position.array; ok(P.every((v) => Number.isFinite(v) && Math.abs(v) <= 36), 'they stay in the box about the viewer');
  const i = 5, s = fx.fall.scale.x, a = P[i * 3] * s + fx.fall.position.x; const v = at(0.4, 250); fx.update(1e-6, 103, 1, v, 250, wind(0, 6), ground); const b = P[i * 3] * s + fx.fall.position.x; const d = Math.abs(a - b) % (70 * s); ok(Math.min(d, 70 * s - d) < 0.01, 'and hang in the air as you walk, not on the lens', d); }
const c1 = fx.fall.material.color.r; SHARED.night.value = 1; run(at(0, 250), 1, wind(0, 6), 0.2); ok(fx.fall.material.color.r < c1 * 0.4, 'they go dark with the hour'); SHARED.night.value = 0;
// ── the chimneys
const S = stackSmoke([{ x: 0, y: 8, z: 0, k: 1, key: 'cottage1', base: 0.2 }, { x: 9, y: 8, z: 0, k: 1, key: 'cottage2' }], { tone: [0.33, 0.4, 0.5], tall: 1.8, puffs: 20, far: 1500 }), SU = S.mesh.material.uniforms;
S.update(1, 10, 18.5, 0, { dir: 1.2, speed: 5 }, 100); ok(S.mesh.visible && SU.uUp.value[0] > 0.9 && Math.abs(SU.uWind.value.x - Math.sin(1.2)) < 1e-6 && Math.abs(SU.uWind.value.y - Math.cos(1.2)) < 1e-6, 'the smoke leans with the wind and the fires are lit at supper');
for (let i = 0; i < 200; i++) S.update(1, 10 + i, 3, 1, null, 100); ok(Math.abs(SU.uUp.value[0] - 0.2) < 0.01 && SU.uUp.value[1] < 0.01 && fireAt('cottage2', 3) === 0, 'at three in the morning only a banked fire smokes'); S.update(1, 10, 18, 0, null, 1600); ok(!S.mesh.visible, 'and nothing is drawn from far away');
ok(S.mesh.geometry.attributes.position.count === 40 && S.mesh.isPoints, 'one draw for all the chimneys');
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
