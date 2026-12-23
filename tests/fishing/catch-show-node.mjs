// The catch is seen for as long as its size is on the screen (catchshow.js): node only, the real player.js, camera.js and catch.js.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/fishing/catch-show-node.mjs     (LOG=1: every case)
// In every place a fish can be caught in, looking level, up and down, from all round, small fish and big: the fish as it is drawn is
// projected into the game's own camera, on every third frame, while the notice is up.
import { register } from 'node:module';
try { register('../ship/hooks.mjs', import.meta.url); } catch (e) { /* the loader has it */ }
const { playerRig } = await import('../move/node-rig.mjs');
const R = await playerRig(), P = R.player, { THREE } = R, W = R.world, C = R.camera, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { catchShow, viewCost } = await import('../../catchshow.js'), { createCatchLog } = await import('../../catch.js'), { speciesById } = await import('../../sealife.js');
catchShow.attach({ scene: R.scene, camera: C, player: P, boat: R.boat, world: W }); catchShow.fx.surface = (x, z, t) => R.ocean.heightAt(x, z, t);
let bad = 0; const ok = (m, c, i = '') => { console.log((c ? 'PASS  ' : 'FAIL  ') + m + (i !== '' ? '  ' + i : '')); if (!c) bad++; };
let room = 'bag'; const state = { g: { stats: { released: 0 }, bag: [{}], hold: [{}] }, addCatch: () => room, emit() {}, isLive: () => false }, log = createCatchLog(state);
const DT = 1 / 30, step = () => { R.step(DT); catchShow.update(DT, R.t); C.updateMatrixWorld(true); C.matrixWorldInverse.copy(C.matrixWorld).invert(); };
const M = new THREE.Matrix4(), nose = V(), tail = V(), mid = V(), hand = V();
/** The fish as it is drawn: nose and tail in the world, or null. */
function drawnFish(slot = 0) { const id = slot ? catchShow.going.sp?.id : catchShow.state.sp?.id; let m = null; R.scene.traverse((o) => { if (o.name === 'catch-' + id) m = o; }); if (!m || !m.visible) return null; m.getMatrixAt(slot, M); if (Math.abs(M.elements[0]) + Math.abs(M.elements[1]) + Math.abs(M.elements[2]) < 1e-6) return null; const b = m.geometry.boundingBox; nose.set(0, 0, b.max.z).applyMatrix4(M); tail.set(0, 0, b.min.z).applyMatrix4(M); return m; }
const seenPart = () => { let n = 0; for (let i = 0; i <= 10; i++) { mid.copy(nose).lerp(tail, i / 10).project(C); if (Math.abs(mid.x) < 0.98 && Math.abs(mid.y) < 0.98 && mid.z < 1) n++; } return n / 11; };
const rigNow = () => (P.mode === 'helm' ? P.debug.helmAnim?.rig : P.debug.anim.rig);
const body = () => { const r = rigNow(); if (!r) return []; return [[r.head, 0.17], [r.chest, 0.19], [r.pelvis, 0.16]].map(([o, rr]) => ({ p: o.getWorldPosition(V()), r: rr })); };
/** Show one and watch it: { least share on the screen, hidden: share of it behind him at worst, gap: hand to jaw, frames without a fish, turn } */
function watch(id, len, look) {
  const sp = speciesById(id), entry = { speciesId: id, name: sp.name, length: len, weight: 2, method: 'rod' }, o = { least: 1, hidden: 0, gap: 0, none: 0, n: 0, side: 1, size: 9 };
  { const p = P.position; catchShow.from(p.x + Math.sin(P.facing) * 1.6, p.y - 0.4, p.z + Math.cos(P.facing) * 1.6); } log.add(entry);
  for (let i = 0; i < 2.75 / DT; i++) {
    if (look) look(); step(); o.n++; if (i % 3) continue; if (!catchShow.on || !drawnFish()) { o.none++; continue; }
    if (i * DT < 0.5) continue;   // (on its way to the hand)
    o.least = Math.min(o.least, seenPart()); if (process.env.TR && o.n % 6 === 1) console.log('   ', (i * DT).toFixed(1), seenPart().toFixed(2), 'pick', catchShow.state.pick, catchShow.state.cost.toFixed(2), 'cam', C.position.distanceTo(P.position).toFixed(1), nose.clone().project(C).toArray().map((v) => v.toFixed(2)).join(), tail.clone().project(C).toArray().map((v) => v.toFixed(2)).join());
    const cam = V().setFromMatrixPosition(C.matrixWorld), bd = body(); let hid = 0; for (let j = 0; j <= 10; j++) { mid.copy(nose).lerp(tail, j / 10); const d = mid.clone().sub(cam), far = d.length(); d.normalize(); if (bd.some((b) => { const e = b.p.clone().sub(cam), a = e.dot(d); return a > 0 && a < far - 0.05 && e.addScaledVector(d, -a).length() < b.r; })) hid++; } o.hidden = Math.max(o.hidden, hid / 11);
    const r = rigNow(); if (r && i * DT > 0.8) { r.handL.getWorldPosition(hand); o.gap = Math.max(o.gap, hand.distanceTo(nose)); }
    { const d = nose.clone().sub(tail).normalize(), l = mid.copy(nose).lerp(tail, 0.5).sub(cam).normalize(); o.side = Math.min(o.side, Math.sqrt(1 - d.dot(l) ** 2)); }
    o.size = Math.min(o.size, nose.clone().project(C).sub(tail.clone().project(C)).multiply(V(C.aspect, 1, 0)).length() / 2);
  }
  return o;
}
const spots = (() => { let land, deep; for (let r = 5; r < 900 && !(land && deep); r += 6) for (let a = 0; a < 6.28; a += 0.25) { const x = Math.cos(a) * r, z = Math.sin(a) * r, g = W.groundAt(x, z), fl = Math.max(...[0, 1, 2, 3].map((i) => Math.abs(W.groundAt(x + Math.cos(i * 1.57) * 4, z + Math.sin(i * 1.57) * 4) - g))); if (!land && g > 1 && g < 4 && fl < 0.6) land = [x, z]; if (!deep && g < -7 && g > -14 && fl < 2.5) deep = [x, z]; } return { land, deep }; })();
const FISH = [['sardine', 0.12], ['snapper', 0.4], ['tuna', 1.1], ['tuna', 2.2]].map(([id, l]) => [speciesById(id) ? id : 'tuna', l]);
const PITCH = { level: 0.15, down: 1.1, up: -0.35 };
const P2 = (pl) => pl === 'at the helm';   // (the sailing camera is some 80 m off: there a fish is a few pixels whatever is done, so only that it is in the picture and in the hand)
const places = {
  'on the beach': () => R.place('walk', ...spots.land, 0.7), 'at the surface': () => R.place('swim', ...spots.deep, 0.7), 'under water': () => R.place('dive', ...spots.deep, 0.7, -4),
  'on deck': () => { R.setTier('sloop'); R.moor(200, -300, 0.7); P.setMode('crew'); }, 'at the helm': () => { R.setTier('sloop'); R.moor(200, -300, 0.7); P.setMode('helm'); },
};
for (const pl in places) for (const pt in PITCH) { if (process.env.ONLY && process.env.ONLY !== pl + ' ' + pt) continue; const helm = P2(pl);
  places[pl](); for (let i = 0; i < 12; i++) step(); const w = { least: 1, hidden: 0, gap: 0, none: 0, side: 1, size: 9 }; let at = '';
  for (const [id, len] of FISH) for (let k = 0; k < 6; k++) {
    const yaw = (P.mode === 'helm' ? R.boat.heading : P.facing) + k * Math.PI / 3; R.cam.reset(yaw, PITCH[pt]); R.cam.settle?.(); step();
    const o = watch(id, len); if (process.env.LOG) console.log('     ', pl, pt, id, len, k * 60, JSON.stringify(o, (q, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
    if (o.least < w.least || o.hidden > w.hidden) at = `${id} ${len} m from ${k * 60} degrees`; for (const q of ['hidden', 'gap', 'none']) w[q] = Math.max(w[q], o[q]); for (const q of ['least', 'side', 'size']) w[q] = Math.min(w[q], o[q]); while (catchShow.on || catchShow.going.on) step();
  }
  ok(`${pl}, looking ${pt}: seen the whole time its size is told`, w.none === 0 && w.least >= 0.6 && (helm || (w.hidden <= 0.4 && w.size > 0.03)), JSON.stringify(w, (q, v) => (typeof v === 'number' ? +v.toFixed(2) : v)) + ' ' + at);
  ok(`  the hand is at its jaw, a flank to the camera`, w.gap < 0.1 && w.side > 0.6, `${w.gap.toFixed(3)} ${w.side.toFixed(2)}`);
}
// one after another: each shows its own
places['on the beach'](); step(); log.add({ speciesId: 'snapper', name: 'a', length: 0.4, weight: 1, method: 'rod' }); for (let i = 0; i < 20; i++) step(); const a1 = catchShow.seen.id, c1 = catchShow.seen.cm; log.add({ speciesId: 'snapper', name: 'b', length: 0.6, weight: 2, method: 'rod' }); step(); const c2 = catchShow.seen.cm; log.add({ speciesId: 'tuna', name: 'c', length: 0.9, weight: 9, method: 'rod' }); step();
ok('quick catches: each shows its own fish', a1 === 'snapper' && c2 > c1 * 1.4 && catchShow.seen.id === 'tuna', `${a1} ${c1} ${c2} ${catchShow.seen.id}`);
// let go: it is seen until the text has gone, then goes back; and nothing is left behind
while (catchShow.on || catchShow.going.on) step(); room = null; log.add({ speciesId: 'snapper', name: 'd', length: 0.4, weight: 1, method: 'rod' }); let held = 0, off = 0, n = 0; while ((catchShow.on || catchShow.going.on) && n++ < 400) { step(); if (catchShow.on) held++; else if (drawnFish(1)) off++; }
ok('one let go is held until its size has been read, then goes', held * DT > 2.6 && held * DT < 3 && off > 10, `${(held * DT).toFixed(2)} s, ${off} frames on its way`); step(); let left = 0; R.scene.traverse((o) => { if (/^catch-/.test(o.name) && o.visible) left++; }); ok('nothing is left in the picture', left === 0, left);
ok('the arm is his own again', (() => { for (let i = 0; i < 20; i++) step(); return catchShow.arm === 0; })());
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
