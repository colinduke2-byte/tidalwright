// The free hand and the fly line (fly.js, rodhold.js) with the real player.js, node only.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/fishing/fly-hand-node.mjs
// The left hand has the line from the first false cast until the fly is in: it hauls on each stroke, comes down to the hip at each strip,
// the line is drawn from the reel through his fist to the first guide, no hand jumps, nothing more is drawn, the casting is as it was.
import { register } from 'node:module';
try { register('../ship/hooks.mjs', import.meta.url); } catch (e) { /* the loader has it */ }
const { playerRig } = await import('../move/node-rig.mjs');
const R = await playerRig(), P = R.player, { THREE } = R, W = R.world, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ctx2d = new Proxy({}, { get: (t, k) => k in t ? t[k] : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}, set: (t, k, v) => { t[k] = v; return true; } });
const mk = () => ({ style: { setProperty() {} }, className: '', textContent: '', innerHTML: '', dataset: {}, width: 1, height: 1, children: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, addEventListener() {}, append() {}, appendChild(c) { return c; }, remove() {}, querySelector: () => mk(), querySelectorAll: () => [], getContext: () => ctx2d });
Object.assign(globalThis.document, { createElement: mk, createElementNS: mk, head: mk(), body: mk(), getElementById: () => null, querySelectorAll: () => [], querySelector: () => null });
const FL = await import('../../fly.js'), { createGameState } = await import('../../state.js'), { rodHold } = await import('../../rodhold.js');
let bad = 0; const ok = (m, c, i = '') => { console.log((c ? 'PASS  ' : 'FAIL  ') + m + (i !== '' ? '  ' + i : '')); if (!c) bad++; };
const make = FL.createFly ?? FL.initFly ?? FL.createFlyFishing; const state = createGameState();
const F = make({ scene: R.scene, camera: R.camera, ocean: R.ocean, world: { groundAt: (x, z) => W.groundAt(x, z), zoneAt: () => ({ kind: 'flats' }) }, state, player: P, log: { add: () => 'bag' }, get: () => null }), D = F.debug, S = F.rodState;
D.noSpawn = true; D.trueCast = true; D.safeHands = true; state.g.money = 2000; for (const item of ['fly-rod', 'fly-line', 'fly-shrimp']) F.shopAct('fly-buy', { item });
const DT = 1 / 60, o = V(), I = { held: false, press: false, release: false }, hL = V(), pl = V(), a = V(); let t = 0;
let spot = null; for (let r = 5; r < 900 && !spot; r += 6) for (let q = 0; q < 6.28; q += 0.25) { const x = Math.cos(q) * r, z = Math.sin(q) * r, g = W.groundAt(x, z); if (g < -0.25 && g > -0.6) { spot = [x, z, Math.atan2(x, z)]; break; } }
R.place('walk', ...spot); P.tool = 'rod'; P.fishing = F;
const w = { jump: 0, off: 0, n: 0 }; const line = () => { const r = R.scene.getObjectByName('fly-rod-line').geometry.attributes.position, n = r.count; let m = 9; hL.set(0, 0, 0); P.debug.anim.rig.handL.getWorldPosition(hL); for (let i = n - 32; i < n; i += 2) m = Math.min(m, a.set((r.getX(i) + r.getX(i + 1)) / 2, (r.getY(i) + r.getY(i + 1)) / 2, (r.getZ(i) + r.getZ(i + 1)) / 2).distanceTo(hL)); return m; };
function step() {
  R.step(DT); t += DT; P.hand.getWorldPosition(o);
  F.update(DT, t, { enabled: true, pressed: new Set(), origin: o, facing: P.facing, aim: null, press: I.press, held: I.held, release: I.release, cancel: false }); I.press = I.release = false;
  rodHold.update(DT, P, F); R.scene.updateMatrixWorld(true); P.debug.anim.rig.handL.getWorldPosition(hL).sub(P.position); if (w.n++ > 1) w.jump = Math.max(w.jump, a.copy(hL).sub(pl).length()); pl.copy(hL);
}
const run = (s, f) => { for (let i = 0; i < s / DT; i++) { step(); f && f(); } };
run(0.6); F.enter(); run(0.8); ok('the rod up, the line in: his left hand is his own', rodHold.at === '', D.rawState);
const down = (g) => { I.held = I.press = true; }, up = () => { I.held = false; I.release = true; };
const at = () => P.debug.anim.rig.chest.worldToLocal(P.debug.anim.rig.handL.getWorldPosition(V()));
down(); run(0.5); let lo = 9, hi = -9; run(2.6, () => { const y = at().y; lo = Math.min(lo, y); hi = Math.max(hi, y); w.off = Math.max(w.off, line()); });
ok('false casting: the hand has the line and hauls on the strokes', rodHold.at === 'line' && hi - lo > 0.06, `${rodHold.at} ${(hi - lo).toFixed(2)} m, state ${D.rawState}`); ok('  the line runs through his fist', w.off < 0.06, w.off.toFixed(3));
let k = 0; while (!(D.u > 0.66 && D.u < 0.78) && k++ < 400) step(); up(); run(2.5); ok('the cast lies on the water, the hand by the rod with the line', D.rawState === 'fishing' && rodHold.at === 'line', D.rawState);
if (D.rawState === 'fishing') {
  run(0.5); const y0 = at().y; let y1 = 9; w.off = 0; down(); step(); up(); run(0.35, () => { y1 = Math.min(y1, at().y); w.off = Math.max(w.off, line()); }); ok('a strip: the hand draws the line down to his hip', y0 - y1 > 0.12, `${(y0 - y1).toFixed(2)} m`); ok('  the line runs through his fist', w.off < 0.06, w.off.toFixed(3)); run(0.6); ok('  and goes back up for the next', Math.abs(at().y - y0) < 0.04, (at().y - y0).toFixed(3));
}
D.forceFight('bonefish'); I.held = true; run(0.8, () => { D.fight.phase = 'rest'; D.fight.pt = 9; }); ok('a fish on: the hand goes to the knob of the reel', rodHold.at === 'knob', rodHold.at);
ok('no hand jumps', w.jump < 0.13, w.jump.toFixed(3) + ' m in a frame');
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
