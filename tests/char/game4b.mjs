// More in-game character shots (agent I, phase 4): the helm from the front, a dive in open water with the mask on.
import { open, ROOT } from '../zone/harness.mjs';
const OUTD = process.env.OUT || `${ROOT}p4shots/char/`;
const h = await open(process.argv[2] || 'index-char.html', 'play=1&hour=10', { width: 1280, height: 720 });
const shot = async (name) => { await h.page.screenshot({ path: `${OUTD}game-${name}.png` }); console.log('shot', name); };
const ev = h.ev;
await ev(() => { const tw = window.__tw; tw.freeze = true; tw.advance(0.5); });
const face = (r, u, f, ty) => ev(([r, u, f, ty]) => {
  const tw = window.__tw, C = tw.camera; let rig = null;
  tw.scene.traverse((o) => { if (o.userData.rig && o.visible && (!o.parent || o.parent.visible)) rig = o.userData.rig; });
  const root = rig.root; root.updateMatrixWorld(true);
  const p = new (C.position.constructor)(), q = rig.chest.getWorldPosition(new (C.position.constructor)());
  const e = root.matrixWorld.elements; let fx = e[8], fz = e[10]; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; const rx = -fz, rz = fx;
  C.position.set(q.x + rx * r + fx * f, q.y + u, q.z + rz * r + fz * f); C.lookAt(q.x, q.y + ty, q.z); C.updateMatrixWorld(true);
  tw.renderer.render(tw.scene, C);
  return { mode: tw.player.mode, hat: rig.hat.visible, mask: rig.mask.visible, fins: rig.LL.fin.visible, wet: rig.wet };
}, [r, u, f, ty]);
await ev(() => { const tw = window.__tw; tw.player.setMode('helm'); tw.advance(3); });
console.log(JSON.stringify(await face(1.2, 0.5, 2.6, 0.0))); await shot('helm-front');
console.log(JSON.stringify(await face(-2.0, 1.2, -3.2, 0.0))); await shot('helm-back');
await ev(() => { const tw = window.__tw, W = tw.world; const x = W.reef.x - 30, z = W.reef.z - 10; tw.boat.position.set(x - 8, 0, z); tw.boat.speed = 0; tw.player.setMode('dive', { x, z, y: -1.6, facing: 0.8 }); tw.advance(0.6); tw.pressed.add('KeyW'); tw.advance(0.8); });
console.log(JSON.stringify(await face(1.4, 0.3, 2.2, 0.1))); await shot('dive-mask');
console.log(JSON.stringify(await face(0.5, 0.25, 1.1, 0.3))); await shot('dive-face');
console.log(JSON.stringify(await face(-2.2, 0.8, -2.6, 0.0))); await shot('dive-back');
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
