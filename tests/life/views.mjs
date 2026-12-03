// Wide views through the normal game camera: dive day, helm day (and helm dive view), night dive. Also draw calls + CPU.
import { open } from './lib.mjs';
import { measure } from './calls.mjs';
const views = [
  ['wide-dive-day', 'play=1&mode=dive&hour=10&px=57&pz=-95&py=-3'],
  ['helm-day', 'play=1&x=62&z=-96&h=0.4&hour=11'],
  ['helm-day-diveview', 'play=1&x=62&z=-96&h=0.4&hour=11&dive=1'],
  ['night-dive', 'play=1&mode=dive&hour=22.5&px=57&pz=-95&py=-3'],
];
const only = process.argv[2];
for (const [name, q] of views) {
  if (only && !only.split(',').includes(name)) continue;
  const { browser, page, logs } = await open(q);
  await page.evaluate(() => { const tw = window.__tw; tw.advance(5); if (tw.player.mode === 'dive') { tw.player.position.y = Math.max(tw.world.groundAt(tw.player.position.x, tw.player.position.z) + 1.5, -4); tw.advance(0.5); } });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `p2shots/life/${name}.png` });
  console.log(name, JSON.stringify(await measure(page)), logs.slice(0, 3).join(' | ') || 'no console errors');
  await browser.close();
}
