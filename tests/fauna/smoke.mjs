// node tests/fauna/smoke.mjs : home island life builds, counts, no console errors.
import { open } from './lib.mjs';
const { browser, page, logs } = await open('play=1&mode=walk');
const r = await page.evaluate(() => {
  const tw = window.__tw, L = tw.islandLife;
  for (let i = 0; i < 40 && !L.stats.colonies.includes('home'); i++) tw.advance(0.25);
  tw.advance(2);
  const C = L._colonies.get('home');
  const byKind = {}; for (const a of C?.agents || []) { const k = a.kit.name + ':' + a.spId; byKind[k] = (byKind[k] || 0) + 1; }
  return { stats: JSON.parse(JSON.stringify(L.stats)), survey: C?.survey, buildMs: C?.buildMs, byKind, kits: Object.fromEntries(Object.entries(L._kits).map(([k, v]) => [k, v.tris])) };
});
console.log(JSON.stringify(r, null, 1));
console.log(logs.join('\n') || 'no console errors');
await browser.close();
