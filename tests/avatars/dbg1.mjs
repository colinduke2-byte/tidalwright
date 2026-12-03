import { open } from './lib.mjs';
const { browser, page, logs } = await open('mode=walk&play=1&px=0.5&pz=-44');
const r = await page.evaluate(async () => {
  const S = await import('/tests/avatars/scenes.js'); const { fake, remote, world } = __tw;
  __tw.advance(2);
  S.spearThrower(fake, 0.5, 1.21, -48, Math.PI, { id: 't' });
  const out = [];
  for (let i = 0; i < 90; i++) { __tw.advance(1/30); const d = remote.debug.get('t'); if (d && i % 6 == 0) out.push([+fake.T.toFixed(2), d.spear, d.spearMesh?.visible, d.spearMesh && [d.spearMesh.position.x.toFixed(1), d.spearMesh.position.y.toFixed(1), d.spearMesh.position.z.toFixed(1)], d.alpha.toFixed(2)]); }
  return out;
});
console.log(JSON.stringify(r)); console.log(logs); await browser.close();
