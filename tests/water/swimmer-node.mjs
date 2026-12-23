// The swimmer, the wader and the diver in the water that is there (player.js with watertouch.js and footmarks.js), on the game's own ground.
//   node --import ./tests/zone/on-index.mjs tests/water/swimmer-node.mjs
import { playerRig } from '../move/node-rig.mjs';
const R = await playerRig(), { player: P, ocean, world: W, scene } = R, { touch } = await import('../../watertouch.js'), { createRipples } = await import('../../ripples.js'), AW = await import('../../animalwater.js');
let bad = 0; const ok = (n, c, i = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}  ${i}`); };
const rip = createRipples({ scene, ocean, camera: R.camera }); touch.init({ scene, ocean, camera: R.camera, ripples: () => rip });
const step = (n) => { for (let i = 0; i < n; i++) { R.step(); touch.update(R.H, R.t); rip.update(R.H, R.t); } };
const beach = (() => { const g = (a, r) => W.groundAt(Math.sin(a) * r, Math.cos(a) * r); let best = null, q = 1e9; for (let a = 0; a < 6.28; a += 0.05) for (let r = 900; r > 30; r -= 2) if (g(a, r) > 0) { while (g(a, r) > 0) r += 0.2; const e = Math.abs(g(a, r - 6) - 0.45) + Math.abs(g(a, r + 6) + 0.6) + Math.abs(g(a, r + 16) + 1.6) * 0.3; if (e < q) { q = e; best = { a, r }; } break; } return best; })();
const at = (out) => [Math.sin(beach.a) * (beach.r + out), Math.cos(beach.a) * (beach.r + out)];
// a swim: every stroke marks the water; out at sea
R.place('swim', 700, -700, 0.5); step(60); let c0 = touch.stats.calls; R.keysTo(['KeyW', 'ShiftLeft']); step(240); ok('a sprint leaves strokes and a beaten trail', touch.stats.calls - c0 > 12, touch.stats.calls - c0); R.keysTo();
// a passing wake lifts the swimmer
{ const f0 = ocean.feelAt; R.place('swim', 700, -700, 0.5); step(120); const y0 = P.position.y - ocean.heightAt(P.position.x, P.position.z, R.t); ocean.feelAt = (x, z, t) => ocean.heightAt(x, z, t) + 0.2; step(120); const y1 = P.position.y - ocean.heightAt(P.position.x, P.position.z, R.t); ocean.feelAt = f0; ok('a passing wake lifts her three quarters of its height', y1 - y0 > 0.09 && y1 - y0 < 0.2, (y1 - y0).toFixed(3) + ' m for 0.2'); }
// into the water from a height
{ c0 = touch.stats.calls; AW.SEA?.clear(); R.place('walk', 700, -700, 0.5, 4); let most = 0; for (let i = 0; i < 150; i++) { step(1); most = Math.max(most, AW.SEA ? AW.SEA.stats().live : 0); } ok('a fall makes a splash that goes away', most > 40, most + ' drops at most'); ok('and she swims', P.mode === 'swim', P.mode); }
// the stream at depth
{ const F = ocean.force, g0 = F.currentAt; F.currentAt = (x, z, t, o = {}) => { o.x = o.sx = 0.28; o.z = o.sz = 0; return o; }; const run = (d) => { R.place('dive', 700, -700, 0, -d); R.keysTo(); P.breath = 1; step(10); const x = P.position.x; for (let i = 0; i < 60; i++) { P.position.y = -d; P.breath = 1; step(1); } return P.position.x - x; }; const s5 = run(5), s10 = run(10); F.currentAt = g0; ok('five metres down the stream still carries her, ten metres down a little', s5 > 0.08 && s5 < 0.15 && s10 > 0.03 && s10 < s5, `${s5.toFixed(3)} and ${s10.toFixed(3)} m a second of 0.28`); }
// the wader
{ let [x, z] = at(4); R.place('walk', x, z, beach.a + Math.PI); step(30); ok('she stands in the shallows', P.mode === 'walk' && P.debug.st.wade > 0.1, `wade ${P.debug.st.wade.toFixed(2)}`); const x0 = P.position.x, z0 = P.position.z; step(240); ok('a quiet sea does not move someone who stands still', Math.hypot(P.position.x - x0, P.position.z - z0) < 0.05, Math.hypot(P.position.x - x0, P.position.z - z0).toFixed(3) + ' m');
  const F = ocean.force, g0 = F.currentAt; F.currentAt = (X, Z, T, o = {}) => { o.x = Math.sin(beach.a + Math.PI) * 1.8; o.z = Math.cos(beach.a + Math.PI) * 1.8; o.sx = o.sz = 0; return o; }; const x1 = P.position.x, z1 = P.position.z; step(30); const d = Math.hypot(P.position.x - x1, P.position.z - z1); F.currentAt = g0; ok('the rush of a breaker shoves her, a step and no more', d > 0.02 && d < 0.5, d.toFixed(2) + ' m in half a second');
  // up the beach: prints and drips
  const land = scene.getObjectByName('tw-footmarks'); c0 = touch.stats.calls; [x, z] = at(2); R.place('walk', x, z, beach.a + Math.PI); R.keysTo(['KeyW']); step(300); R.keysTo(); ok('she walks up the sand and leaves prints', land && land.visible && land.count > 4, `${land && land.count} prints, at ${W.groundAt(P.position.x, P.position.z).toFixed(2)} m`); step(60 * 110); ok('and they are gone in time', !land.visible); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); console.log('beach', JSON.stringify(beach)); process.exit(bad ? 1 : 0);
