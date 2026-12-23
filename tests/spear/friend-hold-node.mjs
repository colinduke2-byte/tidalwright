// How a friend's spear and guns are carried, as remote-players.js draws them (spearhold.js from what is synced). No browser.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/spear/friend-hold-node.mjs   (LOG=1: the numbers)
import { register } from 'node:module';
try { register('../ship/hooks.mjs', import.meta.url); } catch (e) { /* the loader has it */ }
const mk = () => { const o = { style: {}, className: '', textContent: '', dataset: {}, parentNode: null, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, append() {}, appendChild() {}, removeChild() {}, remove() {}, getContext: () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => (/^(create|get)/.test(String(k)) ? { addColorStop() {}, data: new Uint8ClampedArray(4 * (a[2] || 1) * (a[3] || 1)) } : k === 'measureText' ? { width: 10 } : undefined)), set: (t, k, v) => { t[k] = v; return true; } }), width: 1, height: 1 }; return o; };
globalThis.document ??= { createElement: mk, head: mk(), body: mk(), documentElement: mk(), getElementById: () => null, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} };
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {}; globalThis.innerWidth ??= 900; globalThis.innerHeight ??= 600;
const THREE = await import('three'), R = await import('../../remote-players.js'); const { SEA } = await import('../../sealevel.js');
let bad = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS  ' : 'FAIL  ') + n + (i ? '  ' + i : '')); if (!c) bad++; };
const V = (x, y, z) => new THREE.Vector3(x, y, z), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 500); camera.position.set(0, 2, 8); let bed = 0;
const peers = [{ peer: 'a', name: 'Ana', pal: 'coral', p: { sent: 0, name: 'Ana', pal: 'coral', pl: { m: 'walk' }, ev: [] } }];
const rp = R.createRemotePlayers({ scene, net: { peers: () => peers }, ocean: { heightAt: () => SEA.y }, world: { groundAt: () => bed }, boat: { position: V(0, 0, 0), group: new THREE.Group() }, camera });
{ const g = new THREE.Group(); g.name = 'spear-gun'; for (const n of ['band-gun', 'pneu-gun']) { const m = new THREE.Group(); m.name = n; for (let i = 0; i < 10; i++) m.add(new THREE.Object3D()); g.add(m); } scene.add(g); }   // (the guns are copied from the local diver's; what they look like is no matter here)
const now = { pos: V(0, 0, 0), vel: V(0, 0, 0) }; let sn = 0;
function step(n, o, each) { for (let i = 0; i < n; i++) { now.pos.addScaledVector(now.vel, 0.05); const q = peers[0].p; q.sent += 50; q.pl = { m: o.m, x: now.pos.x, y: now.pos.y, z: now.pos.z, f: 0, vx: now.vel.x, vz: now.vel.z, tool: 'spear', seat: null, a: { ...(o.g ? { g: o.g } : {}), ...(o.c ? { c: o.c } : {}), ...(sn ? { sn, sx: 0, sy: 0, sz: 1, sv: 14, sr: 5 } : {}) } }; rp.update(0.05); if (each) each(i); } }
step(4, { m: 'walk' }); const rig = rp.entries[0].rig, by = (n) => { let r = null; scene.traverse((o) => { if (o.name === n) r = o; }); return r; };
rig.autoLOD = false;
const part = (() => { const g = rig.mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, sets = { head: new Set(), trunk: new Set(), legs: new Set() }, skip = new Set(), add = (o, s) => o.traverse((b) => { if (b.isBone) s.add(rig.bones.indexOf(b)); });
  for (const l of [rig.LL, rig.RL]) add(l.hip, sets.legs); for (const a of [rig.L, rig.R]) add(a.sh, skip); add(rig.neck, sets.head); add(rig.pelvis, sets.trunk); for (const s of [sets.head, sets.legs, skip]) for (const i of s) sets.trunk.delete(i);
  const out = { head: [], trunk: [], legs: [] }; for (let i = 0; i < g.attributes.position.count; i += 3) { let bi = 0, bw = -1; for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > bw) { bw = sw.getComponent(i, k); bi = si.getComponent(i, k); } for (const k in out) if (sets[k].has(bi)) out[k].push(i); } return out; })();
const seg = (p, a, b) => { const ab = b.clone().sub(a), t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1); return p.distanceTo(a.clone().addScaledVector(ab, t)); };
let gear = 0; const LIM = { head: 0.01, trunk: 0.005, legs: 0.005 };
function look(name, n, o, { fist = true, from = 8 } = {}) {
  const w = { head: 9, trunk: 9, legs: 9, ground: 9, fist: 0, seen: true }; step(n, { ...o, g: gear }, (i) => {
    if (i < from || i % 2) return; const e = rp.entries[0], gun = gear >= 2, G = gun ? e.gunMesh : e.spearMesh; if (!G || !G.visible) { w.seen = false; return; }
    rig.root.updateMatrixWorld(true); rig.mesh.skeleton.update(); const at = (z) => V(0, gun ? 0.076 : 0, z).applyQuaternion(G.quaternion).add(G.position), a = at(gun ? -0.24 : -0.75), b = at(gun ? 1 : 1.4), r = gun ? 0.034 : 0.022, p = V();
    for (const k in part) for (const j of part[k]) { rig.mesh.getVertexPosition(j, p); p.applyMatrix4(rig.mesh.matrixWorld); w[k] = Math.min(w[k], seg(p, a, b) - r); }
    w.ground = Math.min(w.ground, a.y - bed, b.y - bed); rig.hand.getWorldPosition(p); w.fist = Math.max(w.fist, gun ? p.distanceTo(G.position) : seg(p, a, b)); });
  if (process.env.LOG) console.log('      ' + name, JSON.stringify(w, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
  const f = []; if (!w.seen) f.push('not seen'); for (const k in LIM) if (w[k] < LIM[k]) f.push(`${k} ${w[k].toFixed(3)}`); if (w.ground < 0) f.push(`ground ${w.ground.toFixed(3)}`); if (fist && w.fist > 0.03) f.push(`fist ${w.fist.toFixed(3)}`);
  ok(`a friend's ${['pole spear', 'sling', 'band gun', 'pneumatic gun'][gear]}, ${name}`, !f.length, f.join(', '));
}
for (gear = 0; gear < 4; gear++) {
  bed = 0; now.pos.set(0, 0, 0); now.vel.set(0, 0, 0); look('standing', 30, { m: 'walk' }, { from: 16 }); now.vel.set(0, 0, 1.6); look('walking', 24, { m: 'walk' }); now.vel.set(0, 0, 5); look('running', 24, { m: 'walk' }); now.vel.set(0, 0, 0); look('aiming on land', 24, { m: 'walk', c: 1 });
  bed = -8; now.pos.set(0, SEA.y, 0); look('treading', 40, { m: 'swim' }, { from: 20 }); now.vel.set(0, 0, 1.6); look('swimming', 34, { m: 'swim' }, { from: 12 }); now.vel.set(0, 0, 0); look('aiming at the surface', 30, { m: 'swim', c: 1 }, { from: 14 });
  now.pos.y = -4; now.vel.set(0, 0, 1.6); look('under water', 40, { m: 'dive' }, { from: 20 }); now.vel.set(0, 0, 0); look('hovering', 34, { m: 'dive' }, { from: 12 }); look('aiming under water', 24, { m: 'dive', c: 1 }, { from: 10 });
  sn++; const e = rp.entries[0]; let shown = 0, n = 0; step(30, { m: 'dive', g: gear }, () => { if (e.sp.state !== 0) { n++; if (gear < 2 || e.gunMesh && e.gunMesh.visible) shown++; } }); ok(gear < 2 ? '  its shaft is seen out and back' : '  the gun stays in the hand while its shaft is out', n > 3 && shown === n, `${shown} of ${n}`); look('after the shot', 24, { m: 'dive' }, { from: 14 });
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
