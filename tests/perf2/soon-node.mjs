// A boat in trouble and what the open sea sends (rescues.js, encounters.js): a hull or a person is made in slices while it lies far off, not in one frame.
//   node --expose-gc --import ./tests/zone/on-index.mjs tests/perf2/soon-node.mjs
import { openPage } from '../hitch/page.mjs';
const page = await openPage({ query: 'play=1&hour=11&prewarm=1' }), { tw } = page, MS = 1000 / 120; let bad = 0;
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${x}`); if (!c) bad++; };
const cpu = () => { const u = process.threadCpuUsage ? process.threadCpuUsage() : process.cpuUsage(); return (u.user + u.system) / 1000; };
for (let i = 0; i < 400 && !globalThis.__prewarm; i++) await page.settle(5);
const run = async (n, f) => { let worst = 0, k = -1; for (let i = 0; i < n; i++) { const t = cpu(); page.frame(MS); worst = Math.max(worst, cpu() - t); if ((i & 3) === 3) await page.settle(); if (f && f()) { k = i; break; } } return [worst, k]; };
await run(200); const R = tw.people.rescues, find = (n) => { let q = null; tw.scene.traverse((o) => { if (o.name === n) q = o; }); return q; };
const refs = ['linengull', ...Object.keys((await import('../../rescues.js')).SITES || {})]; let ref = refs.find((r) => R.force(r)); ok('an incident starts', !!ref && !!R.incident, ref);
if (R.incident) {
  const i = R.incident; tw.boat.position.set(i.x + 900, 0, i.z); if (tw.player.mode !== 'helm') tw.player.setMode('helm');
  const [w, k] = await run(600, () => find('rescue-' + i.ref)); ok('from 900 m off her boat is made over several frames', k > 2, `there after ${k + 1} frames, longest frame ${w.toFixed(1)} ms`);
  let people = 0; find('rescue-' + i.ref)?.traverse((o) => { if (o.isSkinnedMesh) people++; }); ok('with her people aboard', people > 0, `${people}`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
