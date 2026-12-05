// Bug-hunt runner: node --import ./tests/zone/on-index.mjs tests/hunt/run.mjs <scenes-module> [filter] [query]
// The module exports `pre` (JS prepended to every scene) and `scenes` [{ name, js }]. Shots go to p4shots/hunt1/<module>/<name>.png.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const mod = await import(new URL(process.argv[2], 'file://' + process.cwd() + '/').href);
const filter = process.argv[3] || '', query = process.argv[4] || 'play=1&mute=1';
const tag = process.argv[2].replace(/^.*\//, '').replace(/\.mjs$/, '');
const dir = ROOT + 'p4shots/hunt1/' + tag + '/'; mkdirSync(dir, { recursive: true });
const h = await open('index.html', query, { width: 1280, height: 720 });
for (const sc of mod.scenes) {
  if (filter && !sc.name.includes(filter)) continue;
  let r;
  try { r = await h.page.evaluate(`(async () => { ${mod.pre || ''}\n${sc.js} })()`); } catch (e) { console.log(sc.name, 'EVAL ERROR', String(e.message).slice(0, 300)); continue; }
  await h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res)))));
  for (let k = 0; k < 3; k++) { try { await h.page.screenshot({ path: dir + sc.name + '.png', timeout: 120000 }); break; } catch (e) { console.log('retry shot', sc.name); } }
  console.log('shot', sc.name, r !== undefined ? JSON.stringify(r) : '');
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
