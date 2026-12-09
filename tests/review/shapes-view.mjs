// Side views of the keelboats' hull shapes (freeboard, sheer, overhangs) on the light viewer page, at anchor.
//   node --import ./tests/zone/on-index.mjs tests/review/shapes-view.mjs [ids] [outDir] [prefix]
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const want = (process.argv[2] || 'sloop,cutter,schooner,classic,smack,lugger,ketch,junk,yacht').split(',').filter(Boolean);
const OUT = (process.argv[3] || ROOT + 'p8shots/shapes').replace(/\/?$/, '/'), pre = process.argv[4] || '';
const views = (process.env.VIEWS || 'side,bow,stern').split(',');
mkdirSync(OUT, { recursive: true });
const h = await open('tests/review/boat-view.html', '', { width: 1100, height: 560 });
const ids = await h.ev(() => window.__tw.Y.TIERS.map((t) => t.id));
const shot = async (name) => { await h.ev(() => window.__tw.draw()); await h.page.screenshot({ path: OUT + pre + name + '.png', timeout: 300000 }); console.log('shot', name); };
for (const id of want) {
  const tier = ids.indexOf(id); if (tier < 0) { console.log('no boat', id); continue; }
  const g = await h.ev(([tier, full]) => { const tw = window.__tw, G = tw.RIG[tier]; tw.fit(tier, full); tw.anchor(); return { L: G.L, bow: G.bow }; }, [tier, !!process.env.FULL]);   // FULL=1: every part fitted
  const L = g.L, bow = g.bow, st = -3.3, mid = (bow + st) / 2;
  // broadside from port, a long lens, the eye a little above the water
  if (views.includes('side')) { await h.ev(([L, mid]) => window.__tw.look(L * 2.6, 1.2, mid, 0, 1.6, mid, 22), [L, mid]); await shot(`${id}-side`); }
  if (views.includes('bow')) { await h.ev(([L, bow]) => window.__tw.look(L * 0.55, 1.6, bow + L * 0.55, 0, 1.0, bow - L * 0.35, 36), [L, bow]); await shot(`${id}-bow`); }
  if (views.includes('ctr')) { await h.ev(([L, st]) => window.__tw.look(L * 0.3, 0.45, st - L * 0.22, 0, 0.5, st + 1.2, 40), [L, st]); await shot(`${id}-ctr`); }
  if (views.includes('stern')) { await h.ev(([L, st]) => window.__tw.look(L * 0.6, 2.2, st - L * 0.55, 0, 1.0, st + L * 0.35, 36), [L, st]); await shot(`${id}-stern`); }
}
await h.close();
