// node tests/fauna/build.mjs <id,...> : build each island's life (teleporting the player there), print timings
import { open } from './lib.mjs';
const ids = (process.argv[2] || 'home').split(',');
const { browser, page, logs } = await open('play=1&mode=walk');
for (const id of ids) {
  const r = await page.evaluate(async ([id]) => {
    const tw = window.__tw, L = tw.islandLife, W = tw.world, I = W.islands.find((r) => r.id === id);
    let best = null;
    if (id !== 'home') for (let k = 0; k < 64 && !best; k++) { const a = k * 2.399; for (let r = I.r * 1.2; r > 0; r -= 4) { const x = I.x + Math.sin(a) * r, z = I.z + Math.cos(a) * r, h = W.groundAt(x, z); if (h > 0.6 && h < 3) { best = { x, z }; break; } } }
    if (best) tw.player.setMode('walk', { x: best.x, z: best.z });
    L.stats.slow.length = 0; L.stats.maxStepMs = 0;
    const t0 = performance.now(); let waited = 0;
    for (let i = 0; i < 600; i++) { tw.advance(0.25); waited += 0.25; const E = W._islands?.list.find((e) => e.I.id === id); if (L.stats.colonies.includes(id) && (!E || E.state !== 'loading')) break; }
    const C = L._colonies.get(id), by = {};
    for (const a of C?.agents || []) { const k = a.kit.name + ':' + a.spId; by[k] = (by[k] || 0) + 1; }
    const E = W._islands?.list.find((e) => e.I.id === id);
    return { id, island: E ? E.state : 'home', sim: waited, wallMs: Math.round(performance.now() - t0), buildMs: Math.round(C?.buildMs), maxStepMs: +L.stats.maxStepMs.toFixed(1), slow: L.stats.slow.slice(0, 12), survey: C?.survey, by, failed: !!C?.failed };
  }, [id]);
  console.log(JSON.stringify(r));
}
console.log(logs.join('\n') || 'no console errors');
await browser.close();
