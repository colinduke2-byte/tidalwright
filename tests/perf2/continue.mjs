// The long frames of Continue: a save made at a place, then the page opened on the title with that save, some seconds of title, the
// Continue button's own callback, and what follows (rec.mjs over page.mjs; node only, processor time).
//   node --expose-gc --import ./tests/zone/on-index.mjs tests/perf2/continue.mjs save <gull|coral|home> <file>
//   node --expose-gc --import ./tests/zone/on-index.mjs tests/perf2/continue.mjs load <file> [--title=900] [--frames=500] [--top=20]
import { readFileSync, writeFileSync } from 'fs';
import { openPage } from '../hitch/page.mjs';
import { recorder } from '../hitch/rec.mjs';
const a = process.argv.slice(2), arg = (k, d) => (a.find((q) => q.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d, KEY = 'tidewright.save.v1', MS = 1000 / 120;
if (a[0] === 'save') {
  const { tw, frame, settle } = await openPage({ query: 'play=1&hour=11' }); const H = (await import('../../oneworld.js'));
  for (let i = 0; i < 20; i++) { frame(MS); await settle(); }
  const G = H.FAR_ISLANDS.find((I) => I.id === 'coral-ringwater'), at = { gull: H.HARBOURS.gullhaven, coral: { x: G.x + Math.sin(G.gate) * (G.rim - 600), z: G.z + Math.cos(G.gate) * (G.rim - 600) }, home: tw.boat.position }[a[1]];
  tw.state.save(); const g = JSON.parse(localStorage.getItem(KEY)); if (a[1] !== 'home') { g.world.boat.x = at.x; g.world.boat.z = at.z; g.world.player = { mode: 'helm' }; }
  writeFileSync(a[2], JSON.stringify(g)); console.log(a[1], JSON.stringify(g.world).slice(0, 300)); process.exit(0);
}
const page = await openPage({ query: 'prewarm=1', storage: { [KEY]: readFileSync(a[1], 'utf8') } }), { tw } = page;
for (let i = 0; i < 400 && !globalThis.__prewarm; i++) await page.settle(5);
const R = await recorder(page), wait = async (n) => { for (let i = 0; i < n; i++) await R.frame(MS); };
R.leg('title'); await wait(+arg('title', 900));
R.leg('continue'); tw.state.saveKey = KEY; if (!tw.state.load()) throw new Error('the save did not load'); tw.menu.skipTitle(); tw.menu.onContinue();   // (menu.js act 'continue')
await wait(+arg('frames', 500));
console.log('at', tw.boat.position.x | 0, tw.boat.position.z | 0, 'paused', tw.state.paused);
console.log(await R.report({ top: +arg('top', 20), tree: +arg('tree', 3) })); process.exit(0);
