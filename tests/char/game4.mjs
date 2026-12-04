// In-game character shots (agent I, phase 4): node tests/char/game4.mjs [page]   -> p4shots/char/game-*.png
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUTD = process.env.OUT || `${ROOT}p4shots/char/`;
mkdirSync(OUTD, { recursive: true });
const h = await open(process.argv[2] || 'index-char.html', 'play=1&hour=10', { width: 1280, height: 720 });
const shot = async (name) => { await h.page.screenshot({ path: `${OUTD}game-${name}.png` }); console.log('shot', name); };
const ev = h.ev;
await ev(() => { const tw = window.__tw; tw.freeze = true; tw.advance(0.5); });
// camera helper: look at the player's head from a point given in the player's own frame (right, up, forward)
const face = (r, u, f, ty = 1.55) => ev(([r, u, f, ty]) => {
  const tw = window.__tw, P = tw.player, C = tw.camera, rig = P.model.userData.rig;
  const root = rig.root; root.updateMatrixWorld(true);
  const e = root.matrixWorld.elements, px = e[12], py = e[13], pz = e[14];
  const fx = e[8], fz = e[10], rx = -fz, rz = fx;      // forward and right in the world
  C.position.set(px + rx * r + fx * f, py + u, pz + rz * r + fz * f); C.lookAt(px, py + ty, pz); C.updateMatrixWorld(true);
  tw.renderer.render(tw.scene, C);
  return { mode: P.mode, tris: rig.stats.triangles, hat: rig.hat.visible, mask: rig.mask.visible, wet: rig.wet, y: +py.toFixed(2) };
}, [r, u, f, ty]);
const render = () => ev(() => { const tw = window.__tw; tw.renderer.render(tw.scene, tw.camera); });
// 1. at the helm, the game's own camera
await ev(() => { const tw = window.__tw; tw.player.setMode('helm'); tw.advance(4); tw.cam.reset(tw.boat.heading); tw.cam.settle(); tw.advance(0.5); });
await render(); await shot('helm');
console.log(JSON.stringify(await face(0.9, 1.5, 1.6, 1.0))); await shot('helm-front');
// 2. walking on the dock
await ev(() => { const tw = window.__tw, D = tw.world.dock; tw.player.setMode('walk', { x: D.x, z: D.zroot - 8, facing: Math.PI }); tw.advance(2); tw.cam.reset(Math.PI); tw.cam.settle();
  tw.pressed.add('KeyW'); tw.advance(0.8); });
await render(); await shot('walk');
console.log(JSON.stringify(await face(1.6, 1.3, 2.6, 1.0))); await shot('walk-front');
await ev(() => { const tw = window.__tw; tw.pressed.delete('KeyW'); tw.advance(1.5); });
console.log(JSON.stringify(await face(0.25, 1.62, 1.0, 1.6))); await shot('portrait');
console.log(JSON.stringify(await face(0.9, 1.3, 3.2, 0.95))); await shot('body');
// 3. the palettes side by side on the dock, in the game's light
await ev(async () => {
  const tw = window.__tw, CH = await import('/character.js'), P = tw.player, D = tw.world.dock;
  const keys = Object.keys(CH.PALETTES); window.__line = [];
  keys.forEach((k, i) => { const r = CH.buildCharacter({ palette: k }); r.root.position.set(P.position.x + (i - (keys.length - 1) / 2) * 0.75, P.position.y, P.position.z - 1.4); r.root.rotation.y = Math.PI; tw.scene.add(r.root);
    r.updateSecondary(0.016, { t: 1 }); r.root.updateMatrixWorld(true); window.__line.push(r); });
  P.model.visible = false;
});
await ev(() => { const tw = window.__tw, P = tw.player, C = tw.camera; C.position.set(P.position.x, P.position.y + 1.5, P.position.z - 6.6); C.lookAt(P.position.x, P.position.y + 0.95, P.position.z - 1.4); C.updateMatrixWorld(true); tw.renderer.render(tw.scene, C); });
await shot('lineup');
await ev(() => { const tw = window.__tw; for (const r of window.__line) tw.scene.remove(r.root); tw.player.model.visible = true; });
// 4. swimming at the surface, then a dive with the mask on
await ev(() => { const tw = window.__tw, W = tw.world; const x = W.reef.x, z = W.reef.z; tw.boat.position.set(x - 6, 0, z); tw.boat.speed = 0; tw.player.setMode('swim', { x, z, facing: 0.8 }); tw.advance(1.5); tw.pressed.add('KeyW'); tw.advance(1.2); tw.cam.settle?.(); });
await render(); await shot('swim');
console.log(JSON.stringify(await face(1.6, 1.0, 2.4, 0.2))); await shot('swim-front');
await ev(() => { const tw = window.__tw, W = tw.world; tw.pressed.delete('KeyW'); const P = tw.player; tw.player.setMode('dive', { x: P.position.x, z: P.position.z, y: -3, facing: 0.8 }); tw.advance(1.0); tw.cam.reset(0.8); tw.cam.settle(); tw.advance(0.3); });
await render(); await shot('dive');
console.log(JSON.stringify(await face(0.7, 0.3, 1.5, 0.3))); await shot('dive-mask');
// 5. out of the water: wet clothes and hair
await ev(() => { const tw = window.__tw, D = tw.world.dock; tw.player.setMode('walk', { x: D.x, z: D.zroot - 8, facing: Math.PI }); tw.advance(1.0); });
console.log(JSON.stringify(await face(0.9, 1.3, 3.2, 0.95))); await shot('wet');
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
