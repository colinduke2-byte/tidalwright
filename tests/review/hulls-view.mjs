// Close views of the hulls (hulls.js), on the light viewer page: bow and stern quarters close to, the bottom and keel from
// under water, at anchor.   node --import ./tests/zone/on-index.mjs tests/review/hulls-view.mjs [ids] [outDir]
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const want = (process.argv[2] || 'sloop,cutter,schooner,classic,smack,lugger').split(',').filter(Boolean);
const OUT = (process.argv[3] || ROOT + 'p8shots/hulls').replace(/\/?$/, '/');
mkdirSync(OUT, { recursive: true });
const h = await open('tests/review/boat-view.html', '', { width: 960, height: 600 });
const ids = await h.ev(() => window.__tw.Y.TIERS.map((t) => t.id));
const shot = async (name) => { await h.ev(() => window.__tw.draw()); await h.page.screenshot({ path: OUT + name + '.png', timeout: 300000 }); console.log('shot', name); };
for (const id of want) {
  const tier = ids.indexOf(id); if (tier < 0) { console.log('no boat', id); continue; }
  const g = await h.ev((tier) => { const tw = window.__tw, G = tw.RIG[tier]; tw.fit(tier, false); tw.anchor(); return { L: G.L, bow: G.bow }; }, tier);
  const L = g.L, bow = g.bow, st = -3.3;
  if (process.env.WEAR) await h.ev((w) => window.__tw.boat.group.traverse((o) => { const u = o.material?.userData?.patina; if (u) u.value.x = w; }), +process.env.WEAR);   // WEAR=0..1: her hull worn
  await h.ev(([L, bow]) => window.__tw.look(L * 0.32, 0.9, bow + L * 0.28, 0, 0.3, bow - 1.2, 40), [L, bow]); await shot(`${id}-bowclose`);
  await h.ev(([L, st]) => window.__tw.look(L * 0.3, 1.0, st - L * 0.32, 0, 0.2, st + 1.2, 40), [L, st]); await shot(`${id}-sternclose`);
  await h.ev(([L, bow]) => window.__tw.look(L * 0.55, -1.6 - L * 0.04, (bow - 3.3) / 2 + 0.5, 0, -0.5, (bow - 3.3) / 2, 44), [L, bow]); await shot(`${id}-keel`);
}
await h.close();
