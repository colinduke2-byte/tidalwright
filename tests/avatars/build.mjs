import { open } from './lib.mjs';
const { browser, page, logs } = await open('mode=walk&play=1&px=22&pz=-16');
console.log(JSON.stringify(await page.evaluate(async () => {
  const { buildCharacter } = await import('/character.js'); const { fake, remote, world } = __tw;
  const t0 = performance.now(); for (let i = 0; i < 5; i++) buildCharacter({ palette: 'coral' }); const build = (performance.now() - t0) / 5;
  const { walkPath } = await import('/tests/avatars/fakenet.js'); fake.clear(); __tw.advance(0.5);
  fake.add('x', { name: 'X', pal: 'moss', path: walkPath({ cx: 22, cz: -16, r: 4, speed: 3, y: (x, z) => world.groundAt(x, z) }) });
  let worst = 0, n = 0; for (let i = 0; i < 60; i++) { const t = performance.now(); __tw.advance(1 / 30); const dt = performance.now() - t; if (remote.debug.get('x') && n++ < 3) worst = Math.max(worst, dt); }
  return { buildMsAvg: +build.toFixed(2), firstFramesStepMs: +worst.toFixed(1) };
}))); await browser.close();
