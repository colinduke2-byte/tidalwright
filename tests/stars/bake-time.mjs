// Prints how long createStars takes (the Milky Way bake). TW_KEEP_PAGE=1 node --import ./tests/zone/on-index.mjs tests/stars/bake-time.mjs
import { openGame } from './lib.mjs';
const { browser, page } = await openGame();
console.log(await page.evaluate(async () => { const S = await import('/stars.js'); const t0 = performance.now(); const s = S.createStars({ scene: new (__tw.scene.constructor)(), camera: __tw.camera }); const t1 = performance.now(); let frames = 0, worst = 0; const info = { hour: 0, day: 1, night: 1, cloud: 0, fog: 0 };
  while (!s.ready) { const a = performance.now(); s.update(0.016, 0, info); worst = Math.max(worst, performance.now() - a); frames++; }
  return `create ${(t1 - t0).toFixed(1)} ms; Milky Way baked over ${frames} updates, slowest ${worst.toFixed(1)} ms`; }));
await browser.close();
