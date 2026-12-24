// A person at the waterline (bodywater.js): where the body cuts the sea, how high he is wet, and what it costs. The real player on the game's own ground.
//   node --import ./tests/zone/on-index.mjs tests/water/body-node.mjs
import { playerRig } from '../move/node-rig.mjs';
const R = await playerRig(), { player: P, ocean, world: W, scene } = R, { bodyWater, sections, newSections, BODY_WET } = await import('../../bodywater.js'), { createRipples } = await import('../../ripples.js');
let bad = 0; const ok = (n, c, i = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}  ${i}`); };
const rip = createRipples({ scene, ocean, camera: R.camera }); bodyWater.init({ ocean, camera: R.camera, ripples: () => rip });
let lead = 0; const mat = { userData: {} }, step = (n) => { for (let i = 0; i < n; i++) { R.step(); R.camera.position.set(P.position.x, P.position.y + 3, P.position.z + 6); lead = bodyWater.step(P.wetBody, P.debug.anim.rig, P.mode, R.H, R.t, mat); rip.update(R.H, R.t); } };
const flat = (lo, hi) => { for (let r = 5; r < 1500; r += 4) for (let a = 0; a < 6.28; a += 0.15) { const x = Math.cos(a) * r, z = Math.sin(a) * r, g = W.groundAt(x, z); if (g > lo && g < hi && [0, 1, 2, 3].every((i) => Math.abs(W.groundAt(x + Math.cos(i * 1.57) * 3, z + Math.sin(i * 1.57) * 3) - g) < 0.4)) return [x, z]; } };
const thigh = flat(-0.85, -0.65), land = flat(1, 3), mesh = scene.getObjectByName('surface-ripples');
R.place('walk', thigh[0], thigh[1], 0.7); step(60);
const S = bodyWater.last, hips = P.debug.anim.rig.pelvis.matrixWorld.elements;
ok('standing in the sea: a line round each leg, and only there', lead === 2 && Math.hypot(S[0].x - S[1].x, S[0].z - S[1].z) > 0.1 && S.slice(0, 2).every((e) => e.hw > 0.04 && e.hw < 0.12 && e.hl < 0.16 && Math.hypot(e.x - hips[12], e.z - hips[14]) < 0.4), `${lead} ${S.slice(0, 2).map((e) => e.hw.toFixed(3) + 'x' + e.hl.toFixed(3))}`);
ok('no draw call more: they are in the rings\' own mesh', rip.stats.collars === 2 && mesh.visible && mesh.count >= 130, `${rip.stats.collars} in one mesh, count ${mesh.count}`);
const sea = ocean.heightAt(P.position.x, P.position.z, R.t), top = BODY_WET.value.y;
ok('wet a hand over the sea', BODY_WET.value.w === 1 && BODY_WET.value.z > sea + 0.02 && BODY_WET.value.z < sea + 0.35, `${(BODY_WET.value.z - sea).toFixed(2)} m over it`);
{ let most = 0, least = 9; R.keysTo(['KeyW']); for (let i = 0; i < 40; i++) { step(1); if (P.mode === 'walk' && P.debug.st.wade > 0.3) { most = Math.max(most, lead); least = Math.min(least, lead); } } R.keysTo(); ok('wading: never without it, never a crowd of them', least >= 1 && most <= 6, `${least} to ${most}`); }
const deep = [700, -700]; R.place('swim', deep[0], deep[1], 0.5); step(90); { let lo = 9, hi = 0; for (let i = 0; i < 60; i++) { step(1); lo = Math.min(lo, lead); hi = Math.max(hi, lead); } ok('treading water: round the chest and what else comes through', lo >= 1 && hi <= 8, `${lo} to ${hi}`); }
R.keysTo(['KeyW']); step(90); { let long = 0; for (let i = 0; i < 40; i++) { step(1); for (let k = 0; k < lead; k++) long = Math.max(long, bodyWater.last[k].hl); } ok('swimming: a long oval along the back', long > 0.2 && long < 0.9, long.toFixed(2)); } R.keysTo();
R.place('dive', deep[0], deep[1], 0.5, -5); step(60); ok('under water: nothing', lead === 0, lead);
R.place('walk', thigh[0], thigh[1], 0.7); step(60); R.place('walk', land[0], land[1], 0.7); step(30); const w1 = BODY_WET.value.w, n1 = lead; step(60 * 30); ok('on the beach: no line, still wet, dry in half a minute', n1 === 0 && w1 > 0.9 && BODY_WET.value.w === 0, `${w1.toFixed(2)} then ${BODY_WET.value.w}`);
P.setMode('helm'); step(5); ok('at the helm: nothing', lead === 0);
R.place('walk', thigh[0], thigh[1], 0.7); step(30); { const o = {}, rig = P.debug.anim.rig; let t0 = performance.now(); for (let i = 0; i < 4000; i++) bodyWater.step(o, rig, 'walk', 1 / 60, R.t, mat); const ms = (performance.now() - t0) / 4000; rip.update(1 / 60, R.t); ok('cost', ms < 0.2, `${ms.toFixed(4)} ms a person a frame`); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
