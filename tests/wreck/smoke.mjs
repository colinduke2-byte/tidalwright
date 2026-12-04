// node tests/wreck/smoke.mjs : loads index-wreck.html, builds every wreck section, prints their sizes and console errors.
import { open } from '../zone/harness.mjs';
const h = await open('index-wreck.html', 'play=1&hour=11');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const WZ = { x: 3100, z: -3200 };
const spots = [['galleon', WZ.x + 150, WZ.z - 40], ['schooner', WZ.x - 60, WZ.z - 250], ['steamer', WZ.x - 230, WZ.z + 110], ['ancient', WZ.x + 40, WZ.z + 320]];
for (const [n, x, z] of spots) {
  const r = await h.ev(([x, z]) => {
    __twTeleport(x + 30, z, 'dive', -8); __tw.advance(2);
    const t0 = performance.now(); __tw.wrecks.buildNow(x, z, 400); const ms = performance.now() - t0;
    return { ms: Math.round(ms), secs: __tw.wrecks.sections.map((s) => `${s.id}:${s.state}:${__tw.wrecks.stats.tris[s.id] ?? '-'}`).join(' ') };
  }, [x, z]);
  console.log(n, JSON.stringify(r));
}
for (const id of ['home', 'plane', 'sub']) {
  const r = await h.ev((id) => { const s = __tw.wrecks.sections.find((q) => q.id === id); if (!s) return 'missing'; __twTeleport(s.cx + 20, s.cz, 'dive', -4); __tw.advance(1); __tw.wrecks.buildNow(s.cx, s.cz, 5); return { at: [Math.round(s.cx), Math.round(s.cy), Math.round(s.cz)], state: s.state, tris: __tw.wrecks.stats.tris[id], g: +__tw.world.groundAt(s.cx, s.cz).toFixed(1) }; }, id);
  console.log(id, JSON.stringify(r));
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
