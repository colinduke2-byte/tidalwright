// node tests/mark/smoke.mjs : load index-mark.html, build every landmark, run a few seconds at each, report errors and stats.
import { open } from '../zone/harness.mjs';
const h = await open('index-mark.html', 'play=1&hour=11');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const ids = await h.ev(() => __tw.landmarks.places.map((p) => p.id));
for (const id of ids) {
  const r = await h.ev((id) => {
    const lm = __tw.landmarks, p = lm.places.find((q) => q.id === id);
    __twTeleport(p.x + 30, p.z + 30, 'swim', null, 0);
    const t0 = performance.now(); lm.buildNow(p.x, p.z, 10); const ms = performance.now() - t0;
    __tw.advance(2);
    const rec = lm.recs.find((r) => r.L.id === id);
    return { id, state: rec.state, buildMs: Math.round(ms), tris: rec.res ? rec.res.tris : 0, pel: { ...__tw.pelagic.stats, byKind: undefined }, kinds: JSON.stringify(__tw.pelagic.stats.byKind) };
  }, id);
  console.log(JSON.stringify(r));
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
