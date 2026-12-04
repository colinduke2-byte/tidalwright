// node tests/shore/shots.mjs <label> id:deg [id:deg ...] : swim in at that bearing (as the survey does), then render the
// spot from behind the player and save p4shots/shore/<label>-<id>-<deg>.png. Prints the survey row for each.
import { open } from '../zone/harness.mjs';
import { readFileSync, mkdirSync } from 'fs';
import { ISLANDS } from '../../atlas.js';
const label = process.argv[2] || 'now';
const OUT = new URL('../../p4shots/shore/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const h = await open(process.env.PAGE || 'index-shore.html', 'play=1', { width: 960, height: 600 });
await h.page.waitForTimeout(1500);
const body = readFileSync(new URL('./survey-page.js', import.meta.url), 'utf8');
for (const spec of process.argv.slice(3)) {
  const [id, deg] = spec.split(':');
  const [row] = await h.page.evaluate(`(${body})(${JSON.stringify({ ATLAS: ISLANDS, ids: [id], step: 1, only: [+deg] })})`);
  console.log(JSON.stringify(row));
  await h.ev(async () => {
    const tw = window.__tw; tw.noRender = false;
    const f = tw.player.position; tw.world._tiles.prime({ x: f.x, y: f.y, z: f.z });
    for (let i = 0; i < 40; i++) { tw.world.update(tw.clock.t, f); tw.discoveries.update(1 / 30, tw.clock.t, f); }
    tw.cam.reset(tw.player.facing, -0.25); tw.cam.settle();
    tw.advance(0.2);
  });
  await h.page.waitForTimeout(400);
  await h.shot !== undefined && h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: `${OUT}${label}-${id}-${deg}.png` });
  await h.ev(() => { window.__tw.noRender = true; });
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
