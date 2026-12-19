// node tests/shore/walk.mjs : steep-land share per island, and straight walks between the home landmarks (walk-page.js).
import { open } from '../zone/harness.mjs';
import { readFileSync } from 'fs';
import { ISLANDS } from '../../atlas.js';
const h = await open(process.env.PAGE || 'index-shore.html', 'play=1', {});
if (process.env.NOSLOPE) {   // compare: the same walks with the slope limit switched off
  const src = readFileSync(new URL('../../player.js', import.meta.url), 'utf8').replace(/const SLOPE_MAX = [0-9.]+;/, 'const SLOPE_MAX = 1e9;');
  await h.page.route('http://tw.test/player.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: src }));
  await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
}
await h.page.waitForTimeout(1500);
const r = await h.page.evaluate(`(${readFileSync(new URL('./walk-page.js', import.meta.url), 'utf8')})(${JSON.stringify({ ATLAS: ISLANDS })})`);
for (const [id, s] of Object.entries(r.steep)) console.log(`${id.padEnd(10)} land samples ${String(s.land).padStart(5)}  steeper than the walking limit ${s.steepPct}%`);
for (const l of r.legs) console.log(`walk ${l[0]} -> ${l[1]}: ${l[2] ? 'arrived in ' + l[3] + ' s' : 'did not arrive, ' + l[4] + ' m short'}`);
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
