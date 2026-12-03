// Solo sailing at the default view: the same scripted sail in index.html (old camera) and index-cam.html (camera.js).
// The camera position and orientation must match.
import { launch, adv, ev, shot } from './lib.mjs';
const L = await launch();
const run = async (page) => {
  const p = await L.open('', { page });
  const out = [];
  const sample = async () => out.push(await ev(p, () => { const c = __tw.camera, b = __tw.boat; return [c.position.x, c.position.y, c.position.z, c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w, b.position.x, b.position.z, b.heading, b.speed]; }));
  const seg = async (s, keys = []) => { await ev(p, (k) => k.forEach((x) => __tw.keys.add(x)), keys); for (let i = 0; i < s * 2; i++) { await adv(p, 0.5); await sample(); } await ev(p, (k) => k.forEach((x) => __tw.keys.delete(x)), keys); };
  await seg(4); await seg(3, ['KeyA']); await seg(4, ['KeyW']); await seg(4, ['KeyD']); await seg(3, ['KeyS']); await seg(6);
  if (page === 'index-cam.html') await shot(p, 'sail-default-view'); else await shot(p, 'sail-default-view-old-camera');
  // Space: dive view toggle, and wheel zoom are part of the sailing view too
  await ev(p, () => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true })); });
  await seg(3);
  await p.close();
  return out;
};
const a = await run('index.html'), b = await run('index-cam.html');
let dp = 0, dq = 0, db = 0;
for (let i = 0; i < a.length; i++) { dp = Math.max(dp, Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1], a[i][2] - b[i][2])); dq = Math.max(dq, ...[3, 4, 5, 6].map((k) => Math.abs(a[i][k] - b[i][k]))); db = Math.max(db, Math.hypot(a[i][7] - b[i][7], a[i][8] - b[i][8])); }
console.log('samples', a.length, '(27 s of sailing with steering and trim, then the dive view): max camera position difference (m)', dp.toExponential(2), '| max quaternion component difference', dq.toExponential(2), '| max boat position difference (m)', db.toExponential(2));
console.log('last sample old', a.at(-1).map((v) => +v.toFixed(3)).join(' '));
console.log('last sample new', b.at(-1).map((v) => +v.toFixed(3)).join(' '));
console.log('console errors:', JSON.stringify(L.errors));
await L.browser.close();
