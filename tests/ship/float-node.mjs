// Things that float (boatride.js floatOn): on the water that is there, tilted by its slope, leaning downwind, headed as asked, a heavy one behind
// a light one; and what a boat tows slows her, a small one most. node --import ./tests/zone/on-index.mjs tests/ship/float-node.mjs
import * as THREE from 'three';
const { floatOn } = await import('../../boatride.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + i : '')); if (!c) fails++; };
const O = new THREE.Object3D(), up = (o) => new THREE.Vector3(0, 1, 0).applyQuaternion(o.quaternion), fwd = (o) => new THREE.Vector3(0, 0, 1).applyQuaternion(o.quaternion);
const flat = { heightAt: () => 0.4 }, ramp = { heightAt: (x) => 0.2 * x };
{ let e = 0; for (let a = -3; a < 3; a += 0.31) { floatOn(O, flat, 0, 5, 5, a, { half: 1, sink: 0.1 }); const f = fwd(O); e = Math.max(e, Math.abs(f.x - Math.sin(a)), Math.abs(f.z - Math.cos(a)), 1 - up(O).y, Math.abs(O.position.y - 0.3)); } ok('on flat water: upright, headed as asked, at its depth', e < 1e-9, e.toExponential(1)); }
{ let e = 0; for (let a = -3; a < 3; a += 0.31) { floatOn(O, ramp, 0, 2, 0, a, { half: 1, share: 1 }); const u = up(O), n = new THREE.Vector3(-0.2, 1, 0).normalize(); e = Math.max(e, u.distanceTo(n), Math.abs(O.position.y - 0.4)); } ok('on a slope: flat on it, whatever its heading', e < 1e-9, e.toExponential(1)); }
{ floatOn(O, { heightAt: () => 0, wind: { dir: Math.PI / 2, speed: 10 } }, 0, 0, 0, 0, { half: 1, wind: 0.2 }); ok('leans downwind', up(O).x > 0.15 && Math.abs(up(O).z) < 1e-9, up(O).x.toFixed(2)); floatOn(O, flat, 0, 0, 0, 0.7, { half: 1, list: 0.3 }); ok('and lies over by its list', Math.abs(Math.acos(up(O).y) - 0.3) < 1e-6); }
{ const sea = { heightAt: (x, z, t) => Math.sin(t) }, top = (o) => { let b = -9, bt = 0; for (let t = 0; t < 6.28; t += 0.01) { floatOn(O, sea, t, 0, 0, 0, o); if (O.position.y > b) { b = O.position.y; bt = t; } } return bt; }; const a = top({ half: 1, lag: 0.05 }), b = top({ half: 1, lag: 0.5 }); ok('a heavy one is behind the sea', b - a > 0.4, `${a.toFixed(2)} s, ${b.toFixed(2)} s`); }
const { make } = await import('./feel-bench.mjs');
{ const run = (load) => { const S = make(0, 7, 0.3, 90); S.boat.towLoad = load; S.hold(90, 40); return S.boat.speed; }, a = run(0), b = run(0.05), c = run(0.1); ok('a cannon in tow costs the sloop some of her speed', b / a < 0.96 && b / a > 0.85 && c < b, `${(100 * b / a).toFixed(0)} %, two ${(100 * c / a).toFixed(0)} %`); }
process.exit(fails ? 1 : 0);
