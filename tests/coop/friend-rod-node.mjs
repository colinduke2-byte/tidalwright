// A friend's rod (remote-players.js, friendrod.js): a reel on it, his winding hand on the knob, turning with it; the rod is still one mesh. No browser.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/coop/friend-rod-node.mjs
import { register } from 'node:module';
try { register('../ship/hooks.mjs', import.meta.url); } catch (e) { /* the loader has it */ }
const mk = () => { const o = { style: {}, className: '', textContent: '', dataset: {}, parentNode: null, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, append() {}, appendChild() {}, removeChild() {}, remove() {}, getContext: () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ width: 10, addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } }) }; return o; };
globalThis.document ??= { createElement: mk, head: mk(), body: mk(), documentElement: mk(), getElementById: () => null, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} };
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {}; globalThis.innerWidth ??= 900; globalThis.innerHeight ??= 600;
const THREE = await import('three'), R = await import('../../remote-players.js'), { SEA } = await import('../../sealevel.js');
let bad = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS  ' : 'FAIL  ') + n + (i !== '' ? '  ' + i : '')); if (!c) bad++; };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 500); camera.position.set(0, 2, 4);
const peer = { peer: 'a', name: 'Ana', pal: 'coral', p: { sent: 0, name: 'Ana', pal: 'coral', pl: {}, ev: [] } };
const rp = R.createRemotePlayers({ scene, net: { peers: () => [peer] }, ocean: { heightAt: () => SEA.y }, world: { groundAt: () => 1 }, boat: { position: V(), group: new THREE.Group() }, camera });
let was = null; const hL = V(), w = { jump: 0 };
const step = (n, a, each) => { for (let i = 0; i < n; i++) { peer.p.sent += 1000 / 60; peer.p.pl = { m: 'walk', x: 0, y: 1, z: 0, f: 0, vx: 0, vz: 0, tool: 'rod', seat: null, a: { ...a } }; rp.update(1 / 60); const e = rp.entries[0]; if (!e || !e.rig) continue; e.rig.root.updateMatrixWorld(true); e.rig.handL.getWorldPosition(hL); if (was && i > 0) w.jump = Math.max(w.jump, was.distanceTo(hL)); was = hL.clone(); each && each(e, i); } };
const far = { bx: 0, by: 0, bz: 12 };
step(90, { rs: 4, ...far }); const e = rp.entries[0], rod = () => e.rodMesh; ok('the rod is out', rod() && rod().visible); let kids = 0; rod().traverse(() => kids++); ok('the reel is part of the rod: one mesh, nothing more to draw', kids === 1, kids);
const g = rod().geometry;
let d = 0, lo = V(9, 9, 9), hi = V(-9, -9, -9); step(30, { rs: 6, rt: 0.5, ...far }); step(120, { rs: 6, rt: 0.5, ...far }, () => { d = Math.max(d, e.fr.state.reelHandle.distanceTo(hL)); lo.min(hL); hi.max(hL); });
ok('his left hand is on the knob all the way round', d < 0.06, d.toFixed(3) + ' m'); ok('and goes round with it', hi.y - lo.y > 0.03, (hi.y - lo.y).toFixed(3) + ' m');
step(60, { rs: 6, rt: 1, rf: 2, ...far }); step(40, { rs: 7, ...far }); step(40, {}); ok('no jump of the hand', w.jump < 0.14, w.jump.toFixed(3) + ' m in a frame');
g.computeBoundingBox(); ok('its shape is sound', Number.isFinite(g.boundingBox.max.z) && g.attributes.position.array.every(Number.isFinite));
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
