// The two hands on the rod (character.js, rodhold.js) with the real player.js and fishing.js, node only.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/fishing/rod-hold-node.mjs     (LOG=1: every state)
// The handle is on the side of the hand that winds; that hand is on the knob all the way round, at the reel's own speed; the rod's butt
// is not in his body, the winding fist not in the reel or his shirt, his right hand on the grip; nothing jumps between two states.
import { register } from 'node:module';
try { register('../ship/hooks.mjs', import.meta.url); } catch (e) { /* the loader has it */ }
const { playerRig } = await import('../move/node-rig.mjs');
const R = await playerRig(), P = R.player, { THREE } = R, W = R.world, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// (the page's elements, as far as the fishing panel wants them)
const ctx2d = new Proxy({}, { get: (t, k) => k in t ? t[k] : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'getImageData' || k === 'createImageData' ? (a, b, c, d) => ({ data: new Uint8ClampedArray(4 * (c ?? a) * (d ?? b)) }) : k === 'measureText' ? () => ({ width: 10 }) : () => {}, set: (t, k, v) => { t[k] = v; return true; } });
const mk = () => ({ style: { setProperty() {} }, className: '', textContent: '', innerHTML: '', dataset: {}, width: 1, height: 1, children: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, addEventListener() {}, append() {}, prepend() {}, appendChild() {}, insertBefore() {}, removeChild() {}, remove() {}, querySelector: () => mk(), querySelectorAll: () => [], getContext: () => ctx2d, getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }) });
Object.assign(globalThis.document, { createElement: mk, createElementNS: mk, head: mk(), body: mk(), getElementById: () => null, querySelectorAll: () => [], querySelector: () => null });
const { createFishing } = await import('../../fishing.js'), { createGameState } = await import('../../state.js'), { rodHold } = await import('../../rodhold.js');
let bad = 0; const ok = (m, c, i = '') => { console.log((c ? 'PASS  ' : 'FAIL  ') + m + (i !== '' ? '  ' + i : '')); if (!c) bad++; };
const F = createFishing({ scene: R.scene, camera: R.camera, boat: R.boat, state: createGameState(), log: { add: () => 'bag' }, ocean: R.ocean, world: { groundAt: (x, z) => W.groundAt(x, z) }, life: { fishNear: () => [], eat() {}, scare() {} } }), D = F.debug, S = F.rodState;
D.safeHands = true; D.noBite = true; P.fishing = F; P.tool = 'rod'; const o = V(), I = { held: false, press: false, release: false }, DT = 1 / 60; let t = 0;
const rig = () => P.debug.anim.rig, hL = V(), hR = V(), a = V(), b = V(), pl = V(), pr = V(), body = [];
function step() {
  R.step(DT); t += DT; P.hand.getWorldPosition(o);
  F.update(DT, t, { enabled: true, aboard: P.mode === 'crew', boat: R.boat, pressed: new Set(), hand: P.hand, handL: P.handL, back: P.back, origin: o, facing: P.facing, aim: P.aim, press: I.press, held: I.held, release: I.release, cancel: false, camYaw: P.facing, keys: null, aimRay: null });
  rodHold.update(DT, P, F); R.scene.updateMatrixWorld(true); I.press = I.release = false;
}
const inBody = (p) => { const r = rig(), c = r.chest.worldToLocal(a.copy(p)), q = r.pelvis.worldToLocal(b.copy(p)); const e = (v, x, y0, y1, z) => (v.y < y0 || v.y > y1 ? 9 : (Math.hypot(v.x / x, v.z / z) - 1) * Math.min(x, z)); return Math.min(e(c, 0.17, -0.05, 0.36, 0.115), e(q, 0.15, -0.1, 0.16, 0.115)); };
/** Run it for secs: the worst of everything. */
function watch(secs, skip = 0) {
  const w = { knob: 0, grip: 0, butt: 9, fist: 9, turn: 0, reel: 0, jumpL: 0, jumpR: 0, n: 0 }; let ph = null; const r = rig();
  for (let i = 0; i < secs / DT; i++) {
    step(); r.handL.getWorldPosition(hL); r.hand.getWorldPosition(hR); const c = P.position; pl.sub(a.copy(hL).sub(c)); pr.sub(a.copy(hR).sub(c));
    if (w.n++ > 1) { w.jumpL = Math.max(w.jumpL, pl.length()); w.jumpR = Math.max(w.jumpR, pr.length()); if (process.env.LOG && pr.length() > 0.1) console.log('jump R', i, D.rawState, pr.length().toFixed(3), a.copy(hR).sub(c).toArray().map((v) => +v.toFixed(2)).join()); } pl.copy(hL).sub(c); pr.copy(hR).sub(c);
    if (i * DT < skip) continue;
    w.grip = Math.max(w.grip, hR.distanceTo(S.hand)); for (const u of [0, 0.12, 0.25]) w.butt = Math.min(w.butt, inBody(V().copy(S.butt).addScaledVector(S.dir, u)) - 0.03);
    if (rodHold.at === 'knob' && rodHold.k === 1) { w.knob = Math.max(w.knob, hL.distanceTo(S.reelHandle)); w.fist = Math.min(w.fist, inBody(hL) - 0.045); }
  }
  if (process.env.LOG) console.log('     ', JSON.stringify(w, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v))); return w;
}
const land = (() => { for (let r = 5; r < 900; r += 6) for (let q = 0; q < 6.28; q += 0.25) { const x = Math.cos(q) * r, z = Math.sin(q) * r, g = W.groundAt(x, z); if (g > 0.5 && g < 3 && Math.max(...[0, 1, 2, 3].map((i) => Math.abs(W.groundAt(x + Math.cos(i * 1.57) * 3, z + Math.sin(i * 1.57) * 3) - g))) < 0.4) return [x, z]; } })();
const places = { 'on the beach': () => R.place('walk', ...land, 0.7), 'on deck': () => { R.setTier('sloop'); R.moor(200, -300, 0.7); P.setMode('crew'); } };
for (const pl0 in places) {
  places[pl0](); D.force('landed', undefined, { pin: false }); for (let i = 0; i < 600 && D.rawState !== 'idle'; i++) step(); { const w = watch(1.2, 0.6); ok(`${pl0}, standing with it: right hand on the grip, the butt clear of him, the left hand his own`, D.rawState === 'idle' && w.grip < 0.02 && w.butt > -0.02 && rodHold.w === 0, `${w.grip.toFixed(3)} ${w.butt.toFixed(3)}`); }
  D.force('wait'); for (let i = 0; i < 60; i++) step();
  { const l = V(0, 1, 0).cross(S.dir).normalize().dot(S.reelHandle.clone().sub(S.hand)); ok(`${pl0}: the handle is on his left, where the hand that winds is`, l > 0.05, l.toFixed(3)); }
  const st = {
    waiting: () => D.force('wait'), 'a bite': () => D.force('bite'),
    'winding a fish in': () => { D.forceSpecies = 'snapper'; D.force('fight', undefined, { yaw: P.facing }); D.fight.phase = 'rest'; D.fight.pt = 9; I.held = true; }, 'a run': () => { D.force('fight', undefined, { yaw: P.facing }); D.fight.phase = 'run'; D.fight.pt = 9; I.held = false; },
  };
  for (const n in st) {
    I.held = false; st[n](); const w = watch(n === 'winding a fish in' ? 3 : 1.5, 0.7); I.held = false;
    ok(`${pl0}, ${n}: right hand on the grip, the butt clear of him`, w.grip < 0.02 && w.butt > -0.02, `${w.grip.toFixed(3)} ${w.butt.toFixed(3)}`);
    if (n !== 'a run' && n !== 'a bite') ok(`  left hand on the knob, clear of his shirt`, w.knob < 0.035 && w.fist > -0.01, `${w.knob.toFixed(3)} ${w.fist.toFixed(3)}`);
    ok('  no hand jumps', w.jumpL < 0.12 && w.jumpR < 0.12, `${w.jumpL.toFixed(3)} ${w.jumpR.toFixed(3)}`);
  }
  // it goes round with the knob: turns of the hand about the crank, and turns of the reel
  D.force('fight', undefined, { yaw: P.facing }); D.fight.phase = 'rest'; D.fight.pt = 99; I.held = true; for (let i = 0; i < 60; i++) step(); let hand = 0, reel = 0, la = null;
  for (let i = 0; i < 120 && D.rawState === 'fight'; i++) { D.fight.phase = 'rest'; D.fight.pt = 9; step(); reel += S.reel * DT; rig().handL.getWorldPosition(hL); const c = R.scene.getObjectByName('fishing-reel').children[2].worldToLocal(hL.clone()), crank = R.scene.getObjectByName('fishing-reel').children[2].rotation.x, q = Math.atan2(c.z, c.y) + crank; if (la !== null) { let d = q - la; d -= Math.round(d / 6.2832) * 6.2832; hand += d; } la = q; }
  ok(`${pl0}: the hand goes round as often as the reel`, Math.abs(hand / 6.2832 - reel) < 0.12 && reel > 1.2, `${(hand / 6.2832).toFixed(2)} and ${reel.toFixed(2)} turns in 2 s`); I.held = false;
  // from one state to the next, start to finish
  F.reset?.(); let w = { jumpL: 0, jumpR: 0 }, at = ''; for (const [n, s] of [['charge', 0.8], ['whip', 0], ['flight', 0.6], ['wait', 1], ['bite', 0.5], ['fight', 1.2], ['landed', 1]]) { if (!s) continue; D.force(n, undefined, { yaw: P.facing, pin: false }); const q = watch(s); for (const k of ['jumpL', 'jumpR']) if (q[k] > w[k]) { w[k] = q[k]; at = n; } }
  ok(`${pl0}: cast to catch, no hand jumps`, w.jumpL < 0.13 && w.jumpR < 0.13, `${w.jumpL.toFixed(3)} ${w.jumpR.toFixed(3)} m in a frame (${at})`);
}
// with a line out he faces it, wherever the view is turned: the rod never goes through him
places['on the beach'](); D.force('wait', undefined, { yaw: P.facing + 2.4 }); let most = 0; for (let i = 0; i < 150; i++) { R.faceAim = true; step(); if (i > 60) most = Math.max(most, Math.abs(Math.atan2(Math.sin(P.facing - Math.atan2(S.dir.x, S.dir.z)), Math.cos(P.facing - Math.atan2(S.dir.x, S.dir.z))))); } R.faceAim = false;
ok('he turns to his line', most < 0.2, most.toFixed(2) + ' rad off');
// the rod of a cast comes over once and stays forward, at 30 frames a second as at 60
for (const fps of [60, 30]) { F.reset?.(); for (let i = 0; i < 60; i++) step(); const h = () => F.update(1 / fps, t += 1 / fps, { enabled: true, aboard: false, boat: R.boat, pressed: new Set(), hand: P.hand, handL: P.handL, back: P.back, origin: o, facing: P.facing, aim: P.aim, press: I.press, held: I.held, release: I.release, cancel: false, camYaw: P.facing }); D.force('idle', undefined, { pin: false }); I.press = I.held = true; h(); I.press = false; for (let i = 0; i < 0.7 * fps; i++) h(); I.held = false; I.release = true; h(); I.release = false; let low = 9, back = 0; for (let i = 0; i < 0.6 * fps; i++) { h(); low = Math.min(low, D.rodPitch); back = Math.max(back, D.rodPitch - low); } ok(`a cast at ${fps} frames a second: the rod does not spring back upright`, low < 0.75 && back < 0.6, `down to ${low.toFixed(2)}, back by ${back.toFixed(2)} rad`); }
// sat on the bench: he fishes sitting, his thighs where they were
places['on deck'](); Object.defineProperty(P, 'benchSeat', { get: () => 0.45, set() {}, configurable: true }); P.tool = 'rod'; for (let i = 0; i < 60; i++) { step(); } D.force('wait'); let hip = 0; for (let i = 0; i < 90; i++) { step(); } hip = rig().LL.hip.rotation.x; D.force('fight', undefined, { yaw: P.facing }); I.held = true; for (let i = 0; i < 60; i++) { D.fight.phase = 'rest'; D.fight.pt = 9; step(); } rig().handL.getWorldPosition(hL);
ok('sat on the bench: he fishes sitting, the hand on the knob', hip < -0.9 && Math.abs(rig().LL.hip.rotation.x - hip) < 0.1 && hL.distanceTo(S.reelHandle) < 0.06, `${hip.toFixed(2)} ${rig().LL.hip.rotation.x.toFixed(2)} ${hL.distanceTo(S.reelHandle).toFixed(3)}`);
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
